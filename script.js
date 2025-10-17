/* =========
   Config
========= */
const CONFIG = {
  BASE_URL: "https://todoapitest.juansegaliz.com",
  ENDPOINT: "/Todos",
};

const $  = (s, c=document) => c.querySelector(s);
const $$ = (s, c=document) => [...c.querySelectorAll(s)];

const Toast = (() => {
  const el = $("#toast");
  return { show(msg, ms=2000){ el.textContent = msg; el.classList.add("show"); setTimeout(()=>el.classList.remove("show"), ms); } };
})();
const Loading = { on(){ $("#loading").classList.remove("hidden"); }, off(){ $("#loading").classList.add("hidden"); } };
const Diag = {
  set({method,url,status,body}) {
    $("#dMethod").textContent = method || "—";
    $("#dUrl").textContent    = url || "—";
    $("#dStatus").textContent = status || "—";
    $("#dBody").textContent   = typeof body === "string" ? body : JSON.stringify(body, null, 2);
  }
};

/* =========
   HTTP
========= */
class Http {
  constructor(base){ this.base = base.replace(/\/+$/,""); }
  url(p){ return this.base + (p.startsWith("/") ? p : "/"+p); }

  async _req(method, path, body){
    const url = this.url(path);
    Diag.set({method, url, status: "…", body: ""});
    const opts = {
      method,
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined
    };
    try{
      const res = await fetch(url, opts);
      const ct  = res.headers.get("content-type") || "";
      const out = ct.includes("application/json") ? await res.json().catch(()=>null) : await res.text().catch(()=>null);
      Diag.set({method, url, status: `HTTP ${res.status}`, body: out ?? ""});
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return out;
    }catch(e){
      Diag.set({method, url, status: "ERROR", body: String(e?.message || e)});
      throw e;
    }
  }

  get(p){    return this._req("GET",    p); }
  delete(p){ return this._req("DELETE", p); }
  put(p,b){  return this._req("PUT",    p, b); }
}

function apiBase(){
  // si hay proxy, usar /proxy + path
  if (CONFIG.PROXY_BASE) return new Http(CONFIG.PROXY_BASE);
  return new Http(CONFIG.BASE_URL);
}
let api = apiBase();

/* =========
   Helpers
========= */
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[m]));
const isISO = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v);
const toLocal = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d)) return "";
  const p = n => String(n).padStart(2,"0");
  return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
const fromLocal = (val) => val ? new Date(val).toISOString() : null;

/* =========
   API adaptada
========= */
async function apiList(){
  const res = await api.get(CONFIG.ENDPOINT);
  // Esperamos { code, data: [...] }
  if (res && Array.isArray(res.data)) return res.data;
  if (Array.isArray(res)) return res; // fallback
  return [];
}
async function apiGetById(id){
  const res = await api.get(`${CONFIG.ENDPOINT}/${encodeURIComponent(id)}`);
  // Esperamos { code, data: {...} }
  if (res && res.data) return res.data;
  return res;
}
async function apiDelete(id){
  return api.delete(`${CONFIG.ENDPOINT}/${encodeURIComponent(id)}`);
}
async function apiPut(id, payload){
  // Payload esperado:
  // { title, description, isCompleted, priority, dueAt }
  return api.put(`${CONFIG.ENDPOINT}/${encodeURIComponent(id)}`, payload);
}

/* =========
   Estado y render
========= */
const state = {
  items: [],
  sortKey: "id",
  sortDir: "asc" // asc|desc
};

function sortItems(items){
  const { sortKey, sortDir } = state;
  const dir = sortDir === "asc" ? 1 : -1;
  const norm = (v) => v==null ? "" : (typeof v === "string" ? v.toLowerCase() : v);
  return [...items].sort((a,b)=>{
    const va = norm(a[sortKey]);
    const vb = norm(b[sortKey]);
    if (va > vb) return dir;
    if (va < vb) return -dir;
    return 0;
  });
}

function fmtDate(v){
  if (!v || v !== "0001-01-01T00:00:00+00:00") return "—";
  try { return new Date(v).toLocaleString(); } catch { return v; }
}

function render(){
  const q = ($("#q").value || "").toLowerCase().trim();
  const filtered = !q ? state.items : state.items.filter(it =>
    JSON.stringify(it).toLowerCase().includes(q)
  );

  const tbody = $("#tbody");
  tbody.innerHTML = "";

  const rows = sortItems(filtered);
  rows.forEach(obj => {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${esc(obj.id)}</td>
      <td>${esc(obj.title)}</td>
      <td>${esc(obj.description ?? "")}</td>
      <td>${obj.isCompleted ? '<span class="status ok">Hecho</span>' : '<span class="status todo">Pendiente</span>'}</td>
      <td>${esc(obj.priority ?? "")}</td>
      <td>${esc(fmtDate(obj.dueAt))}</td>
      <td>${esc(fmtDate(obj.createdAt))}</td>
      <td>${esc(fmtDate(obj.updatedAt))}</td>
      <td>
        <div class="actions">
          <button class="btn" data-act="edit">Editar</button>
          <button class="btn danger" data-act="del">Borrar</button>
        </div>
      </td>
    `;
    tr.querySelector('[data-act="edit"]').onclick = () => openEdit(obj);
    tr.querySelector('[data-act="del"]').onclick  = () => doDelete(obj.id);
    tbody.appendChild(tr);
  });
}

/* =========
   Cargar lista
========= */
async function loadList(){
  try{
    Loading.on();
    const data = await apiList();
    state.items = Array.isArray(data) ? data : [];
    render();
    $("#currentEndpoint").textContent = (CONFIG.PROXY_BASE || CONFIG.BASE_URL) + CONFIG.ENDPOINT;
  }catch(e){
    state.items = [];
    $("#tbody").innerHTML = `<tr><td colspan="9" class="muted" style="padding:12px">No se pudo cargar: ${esc(e.message)}</td></tr>`;
  }finally{
    Loading.off();
  }
}

/* =========
   Editar
========= */
function openEdit(obj){
  $("#f_id").value          = obj.id ?? "";
  $("#f_title").value       = obj.title ?? "";
  $("#f_description").value = obj.description ?? "";
  $("#f_isCompleted").checked = obj.isCompleted;
  $("#f_priority").value    = obj.priority ?? 0;
  $("#f_dueAt").value       = obj.dueAt ? toLocal(obj.dueAt) : "";

  const dlg = $("#dlg");
  dlg.showModal();

  $("#cancel").onclick = () => dlg.close();
  $("#form").onsubmit = async (ev) => {
    ev.preventDefault();
    const id = $("#f_id").value;
    const payload = {
      title: ($("#f_title").value || "").trim(),
      description: ($("#f_description").value || "").trim(),
      isCompleted: $("#f_isCompleted").checked ,
      priority: Number($("#f_priority").value || 0),
      dueAt: fromLocal($("#f_dueAt").value),
    createdAt: "2025-10-16T01:42:31.799Z",
    updatedAt: "2025-10-16T01:42:31.799Z"
    };

    try{
      Loading.on();
      await apiPut(id, payload);
      
      Toast.show("Actualizado");
      dlg.close();
      await loadList();
    }catch(e){ Toast.show("Error: " + e.message); }
    finally{ Loading.off(); }
  };
  console.log({payload});
  
}

/* =========
   Acciones por ID
========= */
async function doGetById(id){
  if (!id && id !== 0){ Toast.show("Ingresa un ID"); return; }
  try{
    Loading.on();
    const obj = await apiGetById(id);
    // mostrar editor directo
    openEdit(obj);
  }catch(e){ Toast.show("Error: " + e.message); }
  finally{ Loading.off(); }
}

async function doDelete(id){
  if (!id && id !== 0){ Toast.show("Ingresa un ID"); return; }
  if (!confirm("¿Eliminar este registro?")) return;
  try{
    Loading.on();
    await apiDelete(id);
    Toast.show("Eliminado");
    await loadList();
  }catch(e){ Toast.show("Error: " + e.message); }
  finally{ Loading.off(); }
}

/* =========
   Eventos UI
========= */
function wire(){
  // ordenar por header
  $$("th[data-sort]").forEach(th => {
    th.addEventListener("click", () => {
      const key = th.dataset.sort;
      if (state.sortKey === key) state.sortDir = state.sortDir === "asc" ? "desc" : "asc";
      else { state.sortKey = key; state.sortDir = "asc"; }
      render();
    });
  });

  $("#q").oninput = render;

  $("#saveCfg").onclick = () => {
    const base = $("#baseUrl").value.trim();
    const ep   = $("#endpoint").value.trim();
    if (!base || !ep) { Toast.show("Config inválida"); return; }
    CONFIG.BASE_URL = base.replace(/\/+$/,"");
    CONFIG.ENDPOINT = ep.startsWith("/") ? ep : "/"+ep;
    api = apiBase();
    Toast.show("Configuración guardada");
    loadList();
  };

  $("#reload").onclick = loadList;

  const doId = () => ($("#idInput").value || "").trim();
  $("#btnGet").onclick       = () => doGetById(doId());
  $("#btnEditById").onclick  = () => doGetById(doId());
  $("#btnDeleteById").onclick= () => doDelete(doId());

  // Enter en input ID = Buscar
  $("#idInput").addEventListener("keydown", e => {
    if (e.key === "Enter") { e.preventDefault(); doGetById(doId()); }
  });
}

/* =========
   Init
========= */
window.addEventListener("DOMContentLoaded", () => {
  $("#baseUrl").value = CONFIG.BASE_URL;
  $("#endpoint").value = CONFIG.ENDPOINT;
  $("#currentEndpoint").textContent = (CONFIG.PROXY_BASE || CONFIG.BASE_URL) + CONFIG.ENDPOINT;

  wire();
  loadList();
});
