const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-Admin-Password',
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...CORS_HEADERS },
  });
}

async function getAdminRow(env) {
  const row = await env.DB.prepare('SELECT * FROM admin_settings WHERE id = 1').first();
  return row || {
    admin_password: 'admin123',
    paywall_enabled: 1,
    package_price: 'Rp 49.000',
    vip_code: 'WIRDAN-FULL2026',
    allow_download: 1,
    locked_video_ids_json: '[]',
    menu_visibility_json: '{}',
    card_visibility_json: '{}',
  };
}

async function ensureAdminSettingsRow(env) {
  await env.DB.prepare(
    "INSERT OR IGNORE INTO admin_settings (id, admin_password, paywall_enabled, package_price, vip_code, allow_download) VALUES (1, 'admin123', 1, 'Rp 49.000', 'WIRDAN-FULL2026', 1)"
  ).run();
}

async function requireAdmin(request, env) {
  const pass = request.headers.get('X-Admin-Password') || '';
  if (!pass) return false;
  const cfg = await getAdminRow(env);
  return pass === cfg.admin_password;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const { pathname } = url;

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    if (pathname.startsWith('/api/')) {
      try {
        if (!env.DB) {
          return json({ error: 'Binding D1 database (DB) belum dikonfigurasi.' }, 500);
        }

        // GET /api/health
        if (pathname === '/api/health' && request.method === 'GET') {
          return json({ ok: true, app: 'WirdanPlay', engine: 'Cloudflare Workers + D1' });
        }

        // GET /api/bootstrap (TANPA membocorkan vipCode atau admin_password)
        if (pathname === '/api/bootstrap' && request.method === 'GET') {
          const cfg = await getAdminRow(env);
          const rankings = await env.DB.prepare(
            'SELECT name, email, score, correct_count AS correctCount, is_paid AS isPaid, updated_at AS updatedAt FROM rankings WHERE is_paid = 1 ORDER BY score DESC, correct_count DESC LIMIT 50'
          ).all();
          const comments = await env.DB.prepare(
            'SELECT id, video_id AS videoId, author_name AS name, author_email AS email, author_role AS role, body AS text, created_at AS time FROM comments ORDER BY id DESC LIMIT 300'
          ).all();
          const customVideos = await env.DB.prepare('SELECT * FROM videos ORDER BY id DESC').all();

          return json({
            config: {
              paywallEnabled: Boolean(cfg.paywall_enabled),
              packagePrice: cfg.package_price,
              allowDownload: Boolean(cfg.allow_download),
              lockedVideoIds: JSON.parse(cfg.locked_video_ids_json || '[]'),
              menuVisibility: JSON.parse(cfg.menu_visibility_json || '{}'),
              cardVisibility: JSON.parse(cfg.card_visibility_json || '{}'),
            },
            rankings: rankings.results || [],
            comments: comments.results || [],
            customVideos: customVideos.results || [],
          });
        }

        // POST /api/users/register (mengembalikan status isPaid asli dari D1)
        if (pathname === '/api/users/register' && request.method === 'POST') {
          const body = await request.json();
          const name = String(body.name || '').trim();
          const email = String(body.email || '').trim().toLowerCase();
          if (!name || !email) return json({ error: 'Nama dan email wajib diisi' }, 400);

          await env.DB.prepare(
            'INSERT INTO users (name, email) VALUES (?, ?) ON CONFLICT(email) DO UPDATE SET name = excluded.name'
          ).bind(name, email).run();

          const userRow = await env.DB.prepare('SELECT is_paid FROM users WHERE email = ?').bind(email).first();
          return json({ ok: true, user: { name, email, isPaid: Boolean(userRow?.is_paid) } });
        }

        // GET /api/users/status?email=... (sinkron status akses penuh dari D1)
        if (pathname === '/api/users/status' && request.method === 'GET') {
          const email = String(url.searchParams.get('email') || '').trim().toLowerCase();
          if (!email) return json({ ok: true, isPaid: false });
          const userRow = await env.DB.prepare('SELECT is_paid FROM users WHERE email = ?').bind(email).first();
          return json({ ok: true, isPaid: Boolean(userRow?.is_paid) });
        }

        // POST /api/vip/redeem (verifikasi kode VIP di sisi server, bukan di browser)
        if (pathname === '/api/vip/redeem' && request.method === 'POST') {
          const body = await request.json();
          const code = String(body.code || '').trim();
          const email = String(body.email || '').trim().toLowerCase();
          const name = String(body.name || '').trim();
          if (!code) return json({ ok: false, error: 'Kode Aktivasi VIP wajib diisi' }, 400);

          const cfg = await getAdminRow(env);
          if (code.toUpperCase() !== String(cfg.vip_code || '').trim().toUpperCase()) {
            return json({ ok: false, error: 'Kode Aktivasi VIP tidak valid' }, 400);
          }

          if (email) {
            await env.DB.prepare(
              'INSERT INTO users (name, email, is_paid) VALUES (?, ?, 1) ON CONFLICT(email) DO UPDATE SET is_paid = 1'
            ).bind(name || email.split('@')[0], email).run();
            await env.DB.prepare('UPDATE rankings SET is_paid = 1 WHERE email = ?').bind(email).run();
          }
          return json({ ok: true, isPaid: true });
        }

        // POST /api/quiz/attempt (cek isPaid dari D1 + cegah farming skor duplikat per video)
        if (pathname === '/api/quiz/attempt' && request.method === 'POST') {
          const body = await request.json();
          const name = String(body.name || '').trim();
          const email = String(body.email || '').trim().toLowerCase();
          const videoId = Number(body.videoId || 0);
          const subTopic = String(body.subTopic || 'Umum');
          const isCorrect = body.isCorrect ? 1 : 0;
          if (!name || !email) return json({ error: 'Nama dan email wajib diisi' }, 400);

          const isAdminReq = await requireAdmin(request, env);
          const userRow = await env.DB.prepare('SELECT is_paid FROM users WHERE email = ?').bind(email).first();
          const authoritativeIsPaid = (userRow?.is_paid ? 1 : 0) || (isAdminReq ? 1 : 0);

          const prevAttempt = videoId > 0
            ? await env.DB.prepare(
                'SELECT id, is_correct FROM quiz_logs WHERE user_email = ? AND video_id = ? ORDER BY is_correct DESC LIMIT 1'
              ).bind(email, videoId).first()
            : null;

          await env.DB.prepare(
            'INSERT INTO quiz_logs (user_name, user_email, video_id, sub_topic, is_correct, is_paid) VALUES (?, ?, ?, ?, ?, ?)'
          ).bind(name, email, videoId, subTopic, isCorrect, authoritativeIsPaid).run();

          // Hitung penambahan skor hanya jika belum pernah mendapat skor penuh pada video ini
          let gain = 0;
          let correctInc = 0;
          if (!prevAttempt) {
            gain = isCorrect ? 25 : 5;
            correctInc = isCorrect ? 1 : 0;
          } else if (!prevAttempt.is_correct && isCorrect) {
            gain = 20;
            correctInc = 1;
          }

          await env.DB.prepare(`
            INSERT INTO rankings (email, name, score, correct_count, is_paid, updated_at)
            VALUES (?, ?, ?, ?, ?, datetime('now'))
            ON CONFLICT(email) DO UPDATE SET
              name = excluded.name,
              score = rankings.score + excluded.score,
              correct_count = rankings.correct_count + excluded.correct_count,
              is_paid = MAX(rankings.is_paid, excluded.is_paid),
              updated_at = datetime('now')
          `).bind(email, name, gain, correctInc, authoritativeIsPaid).run();

          const top = await env.DB.prepare(
            'SELECT name, email, score, correct_count AS correctCount, is_paid AS isPaid, updated_at AS updatedAt FROM rankings WHERE is_paid = 1 ORDER BY score DESC, correct_count DESC LIMIT 50'
          ).all();

          return json({ ok: true, isPaid: Boolean(authoritativeIsPaid), rankings: top.results || [] });
        }

        // GET /api/rankings
        if (pathname === '/api/rankings' && request.method === 'GET') {
          const top = await env.DB.prepare(
            'SELECT name, email, score, correct_count AS correctCount, is_paid AS isPaid, updated_at AS updatedAt FROM rankings WHERE is_paid = 1 ORDER BY score DESC, correct_count DESC LIMIT 50'
          ).all();
          return json({ rankings: top.results || [] });
        }

        // GET /api/comments & POST /api/comments (verifikasi role di server + dukung balasan admin)
        if (pathname === '/api/comments' && request.method === 'GET') {
          const videoId = Number(url.searchParams.get('videoId') || 0);
          const stmt = videoId
            ? env.DB.prepare('SELECT id, video_id AS videoId, author_name AS name, author_email AS email, author_role AS role, body AS text, created_at AS time FROM comments WHERE video_id = ? ORDER BY id DESC').bind(videoId)
            : env.DB.prepare('SELECT id, video_id AS videoId, author_name AS name, author_email AS email, author_role AS role, body AS text, created_at AS time FROM comments ORDER BY id DESC LIMIT 300');
          const rows = await stmt.all();
          return json({ comments: rows.results || [] });
        }

        if (pathname === '/api/comments' && request.method === 'POST') {
          const body = await request.json();
          const videoId = Number(body.videoId || 0);
          const name = String(body.name || '').trim();
          const email = String(body.email || '').trim().toLowerCase();
          const requestedRole = String(body.role || 'free').trim();
          const text = String(body.text || '').trim();
          if (!videoId || !name || !email || !text) {
            return json({ error: 'Data komentar tidak lengkap' }, 400);
          }

          const isAdminReq = await requireAdmin(request, env);
          let role = 'free';
          if (requestedRole === 'admin_reply') {
            if (!isAdminReq) return json({ error: 'Unauthorized: hanya Admin yang dapat membalas sebagai Admin' }, 401);
            role = 'admin_reply';
          } else if (isAdminReq && requestedRole === 'admin') {
            role = 'admin';
          } else {
            const userRow = await env.DB.prepare('SELECT is_paid FROM users WHERE email = ?').bind(email).first();
            role = userRow?.is_paid ? 'full' : 'free';
          }

          const res = await env.DB.prepare(
            'INSERT INTO comments (video_id, author_name, author_email, author_role, body) VALUES (?, ?, ?, ?, ?)'
          ).bind(videoId, name, email, role, text).run();

          return json({ ok: true, id: res.meta?.last_row_id || Date.now(), role }, 201);
        }

        // DELETE /api/comments/:id (Admin only — hapus komentar beserta balasan admin terkait)
        const delCommentMatch = pathname.match(/^\/api\/comments\/(\d+)$/);
        if (delCommentMatch && request.method === 'DELETE') {
          if (!(await requireAdmin(request, env))) return json({ error: 'Unauthorized' }, 401);
          const cid = Number(delCommentMatch[1]);
          await env.DB.prepare(
            "DELETE FROM comments WHERE id = ? OR (author_role = 'admin_reply' AND body LIKE ?)"
          ).bind(cid, `[[REPLY:${cid}]]%`).run();
          return json({ ok: true, id: cid });
        }

        // POST /api/orders (GoPay / QRIS confirmation)
        if (pathname === '/api/orders' && request.method === 'POST') {
          const body = await request.json();
          const buyerName = String(body.name || '').trim();
          const buyerEmail = String(body.email || '').trim().toLowerCase();
          const method = String(body.method || 'QRIS GoPay');
          const refNote = String(body.ref || '').trim();
          if (!buyerName || !refNote) return json({ error: 'Nama dan referensi wajib diisi' }, 400);

          const res = await env.DB.prepare(
            'INSERT INTO payment_orders (buyer_name, buyer_email, method, ref_note) VALUES (?, ?, ?, ?)'
          ).bind(buyerName, buyerEmail, method, refNote).run();

          return json({ ok: true, id: res.meta?.last_row_id }, 201);
        }

        // POST /api/admin/login (verifikasi password D1 & kembalikan orders + vipCode khusus admin)
        if (pathname === '/api/admin/login' && request.method === 'POST') {
          const body = await request.json();
          const cfg = await getAdminRow(env);
          if (String(body.password || '') !== cfg.admin_password) {
            return json({ ok: false, error: 'Password admin salah' }, 401);
          }
          const orders = await env.DB.prepare('SELECT * FROM payment_orders ORDER BY id DESC LIMIT 100').all();
          return json({
            ok: true,
            vipCode: cfg.vip_code,
            orders: orders.results || [],
          });
        }

        // PUT /api/admin/config (simpan pengaturan & sinkronkan videos.is_locked di D1)
        if (pathname === '/api/admin/config' && request.method === 'PUT') {
          if (!(await requireAdmin(request, env))) return json({ error: 'Unauthorized' }, 401);
          await ensureAdminSettingsRow(env);
          const b = await request.json();
          const lockedIds = Array.isArray(b.lockedVideoIds)
            ? b.lockedVideoIds.map((x) => Number(x)).filter((n) => Number.isFinite(n) && n > 0)
            : [];

          await env.DB.prepare(`
            UPDATE admin_settings
            SET paywall_enabled = ?,
                package_price = ?,
                vip_code = ?,
                allow_download = ?,
                locked_video_ids_json = ?,
                menu_visibility_json = ?,
                card_visibility_json = ?,
                updated_at = datetime('now')
            WHERE id = 1
          `).bind(
            b.paywallEnabled ? 1 : 0,
            String(b.packagePrice || 'Rp 49.000'),
            String(b.vipCode || 'WIRDAN-FULL2026'),
            b.allowDownload ? 1 : 0,
            JSON.stringify(lockedIds),
            JSON.stringify(b.menuVisibility || {}),
            JSON.stringify(b.cardVisibility || {})
          ).run();

          // Sinkronkan kolom is_locked pada tabel videos agar konsisten saat refresh
          await env.DB.prepare('UPDATE videos SET is_locked = 0').run();
          if (lockedIds.length > 0) {
            const placeholders = lockedIds.map(() => '?').join(',');
            await env.DB.prepare(`UPDATE videos SET is_locked = 1 WHERE id IN (${placeholders})`)
              .bind(...lockedIds).run();
          }

          return json({ ok: true });
        }

        // PUT /api/admin/password
        if (pathname === '/api/admin/password' && request.method === 'PUT') {
          if (!(await requireAdmin(request, env))) return json({ error: 'Unauthorized' }, 401);
          await ensureAdminSettingsRow(env);
          const b = await request.json();
          const newPass = String(b.newPassword || '').trim();
          if (newPass.length < 4) return json({ error: 'Password minimal 4 karakter' }, 400);
          await env.DB.prepare("UPDATE admin_settings SET admin_password = ?, updated_at = datetime('now') WHERE id = 1")
            .bind(newPass).run();
          return json({ ok: true });
        }

        // POST /api/admin/orders/:id/approve
        const approveMatch = pathname.match(/^\/api\/admin\/orders\/(\d+)\/approve$/);
        if (approveMatch && request.method === 'POST') {
          if (!(await requireAdmin(request, env))) return json({ error: 'Unauthorized' }, 401);
          const id = Number(approveMatch[1]);
          const order = await env.DB.prepare('SELECT * FROM payment_orders WHERE id = ?').bind(id).first();
          await env.DB.prepare("UPDATE payment_orders SET status = 'Disetujui (Full Aktif)' WHERE id = ?").bind(id).run();
          if (order && order.buyer_email) {
            await env.DB.prepare(
              'INSERT INTO users (name, email, is_paid) VALUES (?, ?, 1) ON CONFLICT(email) DO UPDATE SET is_paid = 1'
            ).bind(order.buyer_name || order.buyer_email.split('@')[0], order.buyer_email).run();
            await env.DB.prepare('UPDATE rankings SET is_paid = 1 WHERE email = ?').bind(order.buyer_email).run();
          }
          return json({ ok: true, id });
        }

        // POST /api/admin/videos (Simpan video baru ke D1)
        if (pathname === '/api/admin/videos' && request.method === 'POST') {
          if (!(await requireAdmin(request, env))) return json({ error: 'Unauthorized' }, 401);
          const b = await request.json();
          const topic = String(b.topic || 'TIU').trim();
          const subTopic = String(b.subTopic || 'Umum').trim();
          const title = String(b.title || '').trim();
          if (!title) return json({ error: 'Judul video wajib diisi' }, 400);

          const res = await env.DB.prepare(`
            INSERT INTO videos (
              topic, sub_topic, title, duration, description, formula,
              video_url, thumbnail_url, thumb_fit, thumb_pos, is_locked, quiz_json
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `).bind(
            topic,
            subTopic,
            title,
            Number(b.duration || 60),
            String(b.description || ''),
            String(b.formula || ''),
            String(b.uploadedUrl || b.videoUrl || ''),
            String(b.thumbnailUrl || ''),
            String(b.thumbFit || 'cover'),
            String(b.thumbPos || 'center'),
            b.isLocked ? 1 : 0,
            JSON.stringify(b.quiz || null)
          ).run();

          return json({ ok: true, id: res.meta?.last_row_id || Date.now() }, 201);
        }

        // PUT /api/admin/videos/:id (Update video, thumbnail, status kunci, atau soal di D1)
        const vidIdMatch = pathname.match(/^\/api\/admin\/videos\/(\d+)$/);
        if (vidIdMatch && request.method === 'PUT') {
          if (!(await requireAdmin(request, env))) return json({ error: 'Unauthorized' }, 401);
          const id = Number(vidIdMatch[1]);
          const b = await request.json();
          const exists = await env.DB.prepare('SELECT id FROM videos WHERE id = ?').bind(id).first();

          if (exists) {
            await env.DB.prepare(`
              UPDATE videos
              SET topic = ?, sub_topic = ?, title = ?, duration = ?, description = ?, formula = ?,
                  video_url = ?, thumbnail_url = ?, thumb_fit = ?, thumb_pos = ?, is_locked = ?, quiz_json = ?
              WHERE id = ?
            `).bind(
              String(b.topic || 'TIU'),
              String(b.subTopic || 'Umum'),
              String(b.title || 'Tanpa Judul'),
              Number(b.duration || 60),
              String(b.description || ''),
              String(b.formula || ''),
              String(b.uploadedUrl || b.videoUrl || ''),
              String(b.thumbnailUrl || ''),
              String(b.thumbFit || 'cover'),
              String(b.thumbPos || 'center'),
              b.isLocked ? 1 : 0,
              JSON.stringify(b.quiz || null),
              id
            ).run();
          } else {
            await env.DB.prepare(`
              INSERT INTO videos (
                id, topic, sub_topic, title, duration, description, formula,
                video_url, thumbnail_url, thumb_fit, thumb_pos, is_locked, quiz_json
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `).bind(
              id,
              String(b.topic || 'TIU'),
              String(b.subTopic || 'Umum'),
              String(b.title || 'Tanpa Judul'),
              Number(b.duration || 60),
              String(b.description || ''),
              String(b.formula || ''),
              String(b.uploadedUrl || b.videoUrl || ''),
              String(b.thumbnailUrl || ''),
              String(b.thumbFit || 'cover'),
              String(b.thumbPos || 'center'),
              b.isLocked ? 1 : 0,
              JSON.stringify(b.quiz || null)
            ).run();
          }
          return json({ ok: true, id });
        }

        // DELETE /api/admin/videos/:id (Hapus video dari D1)
        if (vidIdMatch && request.method === 'DELETE') {
          if (!(await requireAdmin(request, env))) return json({ error: 'Unauthorized' }, 401);
          const id = Number(vidIdMatch[1]);
          await env.DB.prepare('DELETE FROM videos WHERE id = ?').bind(id).run();
          return json({ ok: true, id });
        }

        return json({ error: 'Endpoint tidak ditemukan' }, 404);
      } catch (err) {
        return json({ error: err?.message || 'Internal Server Error' }, 500);
      }
    }

    // Serve Frontend Static Assets (public/index.html)
    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }
    return new Response('WirdanPlay Worker aktif. Pastikan folder public/ terhubung.', { status: 200 });
  },
};
