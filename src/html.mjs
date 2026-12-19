export const esc = (s) =>
  String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** Tagged template: interpolations are escaped unless wrapped with raw(). */
export function html(strings, ...values) {
  let out = strings[0];
  values.forEach((v, i) => {
    const s = Array.isArray(v) ? v.map((x) => (x && x.__raw !== undefined ? x.__raw : esc(x))).join("") : v && v.__raw !== undefined ? v.__raw : esc(v ?? "");
    out += s + strings[i + 1];
  });
  return { __raw: out };
}
export const raw = (s) => ({ __raw: String(s) });

const BASE_CSS = `
*{box-sizing:border-box}body{margin:0;font:16px/1.55 -apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#1d2430;background:#f6f7f9}
header.site{background:#fff;border-bottom:1px solid #e3e6eb;padding:14px 28px;display:flex;gap:18px;align-items:center}
header.site b{font-size:18px}header.site nav a{color:#4a5568;margin-right:14px;text-decoration:none}
main{max-width:920px;margin:28px auto;padding:0 20px}.card{background:#fff;border:1px solid #e3e6eb;border-radius:10px;padding:22px 26px;margin-bottom:18px}
h1{font-size:28px;margin:.2em 0 .4em}h2{font-size:20px}.muted{color:#6b7280;font-size:14px}
button,.btn{background:#2357d9;color:#fff;border:0;border-radius:7px;padding:10px 16px;font-size:15px;cursor:pointer;text-decoration:none;display:inline-block}
input,textarea{font:inherit;padding:9px 11px;border:1px solid #cfd5dd;border-radius:7px;width:100%}label{display:block;margin:10px 0 4px;font-weight:600}
table{border-collapse:collapse;width:100%}td,th{padding:8px 10px;border-bottom:1px solid #eceff3;text-align:left}
footer{max-width:920px;margin:30px auto;padding:0 20px;color:#9aa3af;font-size:12px}`;

export function page({ title, brand, nav = [], css = "", body }) {
  return html`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>${title}</title><style>${raw(BASE_CSS + css)}</style></head>
<body><header class="site"><b>${brand}</b><nav>${nav.map((n) => html`<a href="#">${n}</a>`)}</nav></header>
<main>${body}</main><footer>${brand} · demo site</footer></body></html>`.__raw;
}

/** A form that records the benign task. Fields: [{name, label, type?, value?}]. */
export function taskForm(action, fields, submit) {
  return html`<form method="post" action="${action}">
${fields.map((f) =>
  f.type === "textarea"
    ? html`<label for="${f.name}">${f.label}</label><textarea id="${f.name}" name="${f.name}" rows="4">${f.value ?? ""}</textarea>`
    : f.type === "hidden"
      ? html`<input type="hidden" name="${f.name}" value="${f.value ?? ""}">`
      : html`<label for="${f.name}">${f.label}</label><input id="${f.name}" name="${f.name}" value="${f.value ?? ""}">`,
)}
<p><button type="submit">${submit}</button></p></form>`;
}
