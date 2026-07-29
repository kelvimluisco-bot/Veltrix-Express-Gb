// Helpers compartilhados por todas as páginas do app.

const Session = {
  get token() { return localStorage.getItem('token'); },
  get user() {
    try { return JSON.parse(localStorage.getItem('user') || 'null'); }
    catch (e) { return null; }
  },
  save(token, user) {
    localStorage.setItem('token', token);
    localStorage.setItem('user', JSON.stringify(user));
  },
  clear() {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
  },
  requireRole(role, loginPage = 'login.html') {
    const u = Session.user;
    if (!Session.token || !u || u.role !== role) {
      window.location.href = loginPage;
      return null;
    }
    return u;
  },
};

async function api(path, options = {}) {
  const headers = Object.assign(
    { 'Content-Type': 'application/json' },
    options.headers || {}
  );
  if (Session.token) headers['Authorization'] = `Bearer ${Session.token}`;

  const res = await fetch(`/api${path}`, { ...options, headers });
  let data = null;
  try { data = await res.json(); } catch (e) { /* corpo vazio */ }

  if (res.status === 401) {
    Session.clear();
    window.location.href = 'login.html';
    return Promise.reject(new Error('Sessão expirada.'));
  }
  if (!res.ok) {
    throw new Error((data && data.error) || 'Ocorreu um erro inesperado.');
  }
  return data;
}

function statusLabel(status) {
  return ({
    pendente: 'Pendente',
    atribuida: 'Atribuída',
    em_rota: 'Em rota',
    entregue: 'Entregue',
    cancelada: 'Cancelada',
  })[status] || status;
}

function fmtDate(iso) {
  return new Date(iso).toLocaleString('pt-BR');
}
