import { getStore } from "@netlify/blobs";

const SITE = "https://abdikadirmohamud.netlify.app";
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

async function tok(e) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(e + Netlify.env.get("ADMIN_PASSWORD")));
  return [...new Uint8Array(d)].slice(0, 8).map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function mail(to, subject, html) {
  const key = Netlify.env.get("BREVO_API_KEY");
  if (!key) return false;
  try {
    const r = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": key, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        sender: { name: "Abdikadir Mohamud", email: Netlify.env.get("SENDER_EMAIL") || "abdiqaadir259@gmail.com" },
        to: [{ email: to }],
        subject,
        htmlContent: html,
      }),
    });
    return r.ok;
  } catch (e) {
    return false;
  }
}

const wrap = (h) => `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;padding:24px;color:#14141a">${h}</div>`;
const foot = async (e) =>
  `<hr style="border:0;border-top:1px solid #ddd;margin:24px 0"><p style="font-size:12px;color:#777">Waxaad heleysaa email-kan maadaama aad is-diiwaangelisay ${SITE}. <a href="${SITE}/api/content?unsub=${encodeURIComponent(e)}&t=${await tok(e)}">Ka bax liiska</a></p>`;

export default async (req) => {
  const store = getStore("site");
  const url = new URL(req.url);

  if (req.method === "GET") {
    const u = url.searchParams.get("unsub");
    if (u) {
      let ok = false;
      if (url.searchParams.get("t") === (await tok(u))) {
        const subs = (await store.get("subs", { type: "json" })) || [];
        await store.setJSON("subs", subs.filter((x) => x !== u));
        ok = true;
      }
      return new Response(
        `<meta charset="utf-8"><meta name="viewport" content="width=device-width"><body style="font-family:sans-serif;text-align:center;padding:60px 20px"><h2>${ok ? "Waa laguu saaray liiska ✓" : "Link khalad ah"}</h2><p><a href="${SITE}">Ku noqo website-ka</a></p>`,
        { headers: { "content-type": "text/html;charset=utf-8" } }
      );
    }
    return Response.json((await store.get("content", { type: "json" })) || {});
  }

  const b = await req.json();

  if (b.action === "subscribe") {
    const e = String(b.email || "").trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) || e.length > 120) return new Response("bad", { status: 400 });
    const subs = (await store.get("subs", { type: "json" })) || [];
    if (!subs.includes(e) && subs.length < 2000) {
      subs.push(e);
      await store.setJSON("subs", subs);
      await mail(
        e,
        "Mahadsanid, waad is-diiwaangelisay",
        wrap(`<h2>Soo dhawoow! 👋</h2><p>Waad ku mahadsan tahay inaad is-diiwaangelisay. Marka qoraal, buug ama mashruuc cusub la daabaco ee <a href="${SITE}">abdikadirmohamud.netlify.app</a>, waxaad heli doontaa ogeysiis.</p>` + (await foot(e)))
      );
    }
    return Response.json({ ok: true });
  }

  if (b.password !== Netlify.env.get("ADMIN_PASSWORD")) return new Response("Unauthorized", { status: 401 });

  const subs = (await store.get("subs", { type: "json" })) || [];
  if (b.action === "stats") return Response.json({ subs: subs.length });

  let sent = 0;
  if (b.content) {
    const old = await store.get("content", { type: "json" });
    await store.setJSON("content", b.content);
    if (old && b.notify && subs.length) {
      const K = [["posts", "Qoraal cusub", "b"], ["books", "Buug cusub", "n"], ["projects", "Mashruuc cusub", "d"]];
      let items = "";
      for (const [k, label, d] of K) {
        const had = new Set((old[k] || []).map((x) => x.t));
        for (const x of b.content[k] || []) {
          if (!had.has(x.t)) items += `<h3 style="margin:18px 0 4px">${label}: ${esc(x.t)}</h3><p style="margin:0;color:#444">${esc(String(x[d] || "").slice(0, 220))}</p>`;
        }
      }
      if (items) {
        const list = subs.slice(0, 250);
        for (let i = 0; i < list.length; i += 10) {
          const res = await Promise.all(
            list.slice(i, i + 10).map(async (e) =>
              mail(
                e,
                "Wax cusub ayaa website-ka lagu daray",
                wrap(`<h2>Wax cusub 🎉</h2>${items}<p style="margin-top:22px"><a href="${SITE}" style="background:#5b4bff;color:#fff;padding:12px 20px;border-radius:99px;text-decoration:none">Fur website-ka</a></p>` + (await foot(e)))
              )
            )
          );
          sent += res.filter(Boolean).length;
        }
      }
    }
  }
  return Response.json({ ok: true, sent });
};

export const config = { path: "/api/content" };
