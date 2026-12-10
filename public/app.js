const authView = document.querySelector('#auth-view');
const appView = document.querySelector('#app-view');
const authNotice = document.querySelector('#notice');
const dashboardNotice = document.querySelector('#dashboard-notice');
const loginForm = document.querySelector('#login-form');
const registerForm = document.querySelector('#register-form');
const doctorFields = document.querySelector('#doctor-fields');
const patientFields = document.querySelector('#patient-fields');
const registerRole = document.querySelector('#register-role');
let doctorAppointments = [];
let doctorWeekStart = startOfWeek(new Date());
let doctorSelectedDate = dateKey(new Date());

function showNotice(element, message, isError = false) {
  element.textContent = message;
  element.classList.toggle('error', isError);
  element.hidden = false;
}

function clearNotice(element) {
  element.textContent = '';
  element.hidden = true;
  element.classList.remove('error');
}

async function request(path, options = {}) {
  const response = await fetch(path, {
    credentials: 'same-origin',
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    },
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || 'No se pudo completar la solicitud.');
  return result;
}

function escapeHtml(value = '') {
  return String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character]);
}

function serializeForm(form) {
  return Object.fromEntries(new FormData(form).entries());
}

function setFormBusy(form, busy) {
  form.querySelectorAll('button[type="submit"]').forEach((button) => {
    button.disabled = busy;
  });
}

function activateAuthTab(tabName) {
  const isLogin = tabName === 'login';
  document.querySelectorAll('[data-auth-tab]').forEach((button) => {
    const active = button.dataset.authTab === tabName;
    button.classList.toggle('active', active);
    button.setAttribute('aria-selected', String(active));
  });
  loginForm.hidden = !isLogin;
  registerForm.hidden = isLogin;
  document.querySelector('#auth-title').textContent = isLogin ? 'Qué gusto verte' : 'Comienza por aquí';
  document.querySelector('#auth-description').textContent = isLogin
    ? 'Inicia sesión para continuar.'
    : 'Crea una cuenta para organizar tus citas.';
  clearNotice(authNotice);
}

function setRegistrationRole() {
  const isDoctor = registerRole.value === 'medico';
  doctorFields.hidden = !isDoctor;
  patientFields.hidden = isDoctor;
  doctorFields.querySelector('[name="especialidad"]').required = isDoctor;
  patientFields.querySelector('[name="edad"]').disabled = isDoctor;
  patientFields.querySelector('[name="telefono"]').disabled = isDoctor;
  doctorFields.querySelector('[name="telefono_medico"]').disabled = !isDoctor;
}

function formatDate(dateString) {
  const date = new Date(`${dateString}T12:00:00`);
  if (Number.isNaN(date.getTime())) return escapeHtml(dateString);
  return new Intl.DateTimeFormat('es-MX', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

function dateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function dateFromKey(key) {
  return new Date(`${key}T12:00:00`);
}

function addDays(date, amount) {
  const result = new Date(date);
  result.setDate(result.getDate() + amount);
  return result;
}

function startOfWeek(date) {
  const result = new Date(date);
  result.setHours(12, 0, 0, 0);
  result.setDate(result.getDate() - ((result.getDay() + 6) % 7));
  return result;
}

function formatWeekRange(start) {
  const end = addDays(start, 6);
  const options = { day: 'numeric', month: 'short' };
  const first = new Intl.DateTimeFormat('es-MX', options).format(start);
  const last = new Intl.DateTimeFormat('es-MX', { ...options, year: 'numeric' }).format(end);
  return `${first} — ${last}`;
}

function statusLabel(status) {
  return ({
    pendiente: 'Pendiente',
    confirmada: 'Confirmada',
    rechazada: 'Rechazada',
    cancelada: 'Cancelada',
    completada: 'Completada',
    aprobada: 'Aprobada',
  })[status] || status;
}

function appointmentCard(cita, role, changes = []) {
  const person = role === 'paciente' ? cita.medico : cita.paciente;
  const personLabel = person
    ? role === 'paciente'
      ? `Dr. ${escapeHtml(person.nombre)}${person.especialidad ? ` · ${escapeHtml(person.especialidad)}` : ''}`
      : `Paciente: ${escapeHtml(person.nombre)}`
    : '';
  const change = changes.find((item) => String(item.cita?._id || item.cita) === String(cita._id)
    && item.estado === 'pendiente');
  const changeState = changes.filter((item) => String(item.cita?._id || item.cita) === String(cita._id));
  const canCancel = role === 'paciente' && ['pendiente', 'confirmada'].includes(cita.estado);
  const canReschedule = role === 'paciente' && cita.estado === 'confirmada' && !change;
  const actions = role === 'medico' && cita.estado === 'pendiente'
    ? `<div class="review-actions">
        <button class="button small approve" type="button" data-appointment-action="confirmar" data-id="${escapeHtml(cita._id)}">Confirmar cita</button>
        <button class="button small reject" type="button" data-appointment-action="rechazar" data-id="${escapeHtml(cita._id)}">Rechazar</button>
      </div>`
    : '';
  const cancelButton = canCancel
    ? `<button class="button small quiet" type="button" data-cancel-id="${escapeHtml(cita._id)}">Cancelar cita</button>`
    : '';
  const reschedule = canReschedule
    ? `<form class="reschedule-form" data-reschedule-id="${escapeHtml(cita._id)}">
        <label>Nueva fecha<input name="nueva_fecha" type="date" min="${new Date().toISOString().slice(0, 10)}" required></label>
        <label>Nueva hora<input name="nueva_hora" type="time" step="1800" required></label>
        <label>Motivo del cambio<textarea name="motivo" rows="2" maxlength="500" required placeholder="Cuéntanos por qué necesitas cambiarla"></textarea></label>
        <button class="button small quiet" type="submit">Solicitar cambio</button>
      </form>`
    : '';
  const changesHtml = changeState.map((item) =>
    `<p class="request-note">Cambio solicitado para ${formatDate(item.nueva_fecha)} a las ${escapeHtml(item.nueva_hora)} · <span class="status ${escapeHtml(item.estado)}">${escapeHtml(statusLabel(item.estado))}</span></p>`,
  ).join('');

  return `<article class="appointment-card">
    <div class="appointment-top">
      <div>
        <p class="appointment-date">${formatDate(cita.fecha)} · ${escapeHtml(cita.hora)}</p>
        <p class="appointment-person">${personLabel}</p>
      </div>
      <span class="status ${escapeHtml(cita.estado)}">${escapeHtml(statusLabel(cita.estado))}</span>
    </div>
    <p class="appointment-reason">${escapeHtml(cita.motivo)}</p>
    ${change ? `<p class="request-note">Tienes una solicitud de cambio pendiente para ${formatDate(change.nueva_fecha)} a las ${escapeHtml(change.nueva_hora)}.</p>` : ''}
    ${changesHtml}
    ${actions}
    ${cancelButton ? `<div class="card-actions">${cancelButton}</div>` : ''}
    ${reschedule}
  </article>`;
}

function showEmpty(element, message) {
  element.innerHTML = `<div class="empty-state"><span class="empty-icon" aria-hidden="true">＋</span>${escapeHtml(message)}</div>`;
}

function doctorAgendaCard(cita) {
  const patientName = escapeHtml(cita.paciente?.nombre || 'Paciente');
  const status = escapeHtml(cita.estado || 'pendiente');
  const actions = cita.estado === 'pendiente'
    ? `<div class="review-actions">
        <button class="button small approve" type="button" data-appointment-action="confirmar" data-id="${escapeHtml(cita._id)}">Confirmar cita</button>
        <button class="button small reject" type="button" data-appointment-action="rechazar" data-id="${escapeHtml(cita._id)}">Rechazar</button>
      </div>`
    : '';
  return `<article class="daily-appointment${cita.estado === 'pendiente' ? ' is-pending' : ''}">
    <div class="daily-time">${escapeHtml(cita.hora)}</div>
    <div class="daily-marker" aria-hidden="true"><span></span></div>
    <div class="daily-appointment-card">
      <div class="appointment-top">
        <div>
          <p class="daily-patient">${patientName}</p>
          <p class="appointment-person">Consulta médica</p>
        </div>
        <span class="status ${status}">${escapeHtml(statusLabel(cita.estado || 'pendiente'))}</span>
      </div>
      <p class="appointment-reason">${escapeHtml(cita.motivo || 'Sin motivo indicado.')}</p>
      ${actions}
    </div>
  </article>`;
}

function renderDoctorAgenda() {
  const picker = document.querySelector('#doctor-day-picker');
  const activeCitas = doctorAppointments.filter((cita) =>
    ['pendiente', 'confirmada'].includes(cita.estado || 'pendiente'),
  );
  const dayNames = new Intl.DateTimeFormat('es-MX', { weekday: 'short' });
  const dayNumbers = new Intl.DateTimeFormat('es-MX', { day: 'numeric' });
  const days = Array.from({ length: 7 }, (_, index) => addDays(doctorWeekStart, index));
  document.querySelector('#doctor-week-label').textContent = formatWeekRange(doctorWeekStart);
  picker.innerHTML = days.map((date) => {
    const key = dateKey(date);
    const count = activeCitas.filter((cita) => cita.fecha === key).length;
    const selected = key === doctorSelectedDate;
    return `<button class="doctor-day${selected ? ' selected' : ''}${count ? ' has-appointments' : ''}" type="button" data-doctor-date="${key}" aria-pressed="${selected}">
      <span>${escapeHtml(dayNames.format(date).replace('.', ''))}</span>
      <strong>${dayNumbers.format(date)}</strong>
      <small>${count ? `${count} ${count === 1 ? 'cita' : 'citas'}` : 'Libre'}</small>
    </button>`;
  }).join('');

  const dayAppointments = activeCitas
    .filter((cita) => cita.fecha === doctorSelectedDate)
    .sort((first, second) => first.hora.localeCompare(second.hora));
  const selectedDate = dateFromKey(doctorSelectedDate);
  document.querySelector('#doctor-selected-date').textContent = new Intl.DateTimeFormat('es-MX', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(selectedDate);
  const pendingCount = dayAppointments.filter((cita) => cita.estado === 'pendiente').length;
  const confirmedCount = dayAppointments.length - pendingCount;
  document.querySelector('#doctor-day-count').textContent = `${dayAppointments.length} ${dayAppointments.length === 1 ? 'cita' : 'citas'}`;
  document.querySelector('#doctor-day-summary').textContent = dayAppointments.length
    ? `${confirmedCount} confirmadas · ${pendingCount} por revisar`
    : 'Sin consultas agendadas';

  const list = document.querySelector('#doctor-appointments');
  if (dayAppointments.length === 0) {
    showEmpty(list, 'Este día no tienes citas pendientes ni confirmadas.');
  } else {
    list.innerHTML = `<div class="daily-timeline">${dayAppointments.map(doctorAgendaCard).join('')}</div>`;
  }
}

async function loadDoctors() {
  const { doctores } = await request('/api/doctores');
  const select = document.querySelector('#doctor-select');
  select.innerHTML = '<option value="">Selecciona un médico</option>';
  doctores.forEach((doctor) => {
    const option = document.createElement('option');
    option.value = doctor._id;
    option.textContent = `${doctor.nombre} · ${doctor.especialidad}`;
    select.append(option);
  });
  if (doctores.length === 0) {
    select.innerHTML = '<option value="">Aún no hay médicos registrados</option>';
  }
}

async function loadPatientDashboard() {
  const [{ citas }, { modificaciones }] = await Promise.all([
    request('/api/citas'),
    request('/api/modificaciones'),
  ]);
  const list = document.querySelector('#patient-appointments');
  if (citas.length === 0) {
    showEmpty(list, 'Todavía no tienes citas. Cuando solicites una, aparecerá aquí.');
    return;
  }
  list.innerHTML = citas.map((cita) => appointmentCard(cita, 'paciente', modificaciones)).join('');
}

async function loadDoctorDashboard() {
  const [{ citas }, { modificaciones }] = await Promise.all([
    request('/api/citas'),
    request('/api/modificaciones'),
  ]);
  doctorAppointments = citas;
  renderDoctorAgenda();
  const changeRequests = document.querySelector('#doctor-modifications');

  const requests = modificaciones.filter((item) => item.estado === 'pendiente');
  if (requests.length === 0) showEmpty(changeRequests, 'No hay solicitudes de cambio pendientes.');
  else {
    changeRequests.innerHTML = requests.map((item) => {
      const cita = item.cita;
      return `<article class="appointment-card">
        <div class="appointment-top">
          <div>
            <p class="appointment-date">${formatDate(item.nueva_fecha)} · ${escapeHtml(item.nueva_hora)}</p>
            <p class="appointment-person">Paciente: ${escapeHtml(cita?.paciente?.nombre || 'Paciente')}</p>
          </div>
          <span class="status pendiente">Pendiente</span>
        </div>
        <p class="appointment-reason">Horario actual: ${formatDate(cita.fecha)} · ${escapeHtml(cita.hora)}</p>
        <p class="request-note">${escapeHtml(item.motivo)}</p>
        <div class="review-actions">
          <button class="button small approve" type="button" data-modification-action="aprobar" data-id="${escapeHtml(item._id)}">Aprobar cambio</button>
          <button class="button small reject" type="button" data-modification-action="rechazar" data-id="${escapeHtml(item._id)}">Rechazar</button>
        </div>
      </article>`;
    }).join('');
  }
}

async function openDashboard(user) {
  clearNotice(authNotice);
  authView.hidden = true;
  appView.hidden = false;
  document.querySelector('#account-name').textContent = user.nombre;
  document.querySelector('#account-role').textContent = user.rol;
  const isDoctor = user.rol === 'medico';
  document.querySelector('#patient-dashboard').hidden = isDoctor;
  document.querySelector('#doctor-dashboard').hidden = !isDoctor;
  try {
    if (isDoctor) await loadDoctorDashboard();
    else {
      document.querySelector('#patient-name').textContent = user.nombre.split(' ')[0];
      await Promise.all([loadDoctors(), loadPatientDashboard()]);
    }
  } catch (error) {
    showNotice(dashboardNotice, error.message, true);
  }
}

function showAuth() {
  appView.hidden = true;
  authView.hidden = false;
}

document.querySelectorAll('[data-auth-tab]').forEach((button) => {
  button.addEventListener('click', () => activateAuthTab(button.dataset.authTab));
});

registerRole.addEventListener('change', setRegistrationRole);
setRegistrationRole();

loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearNotice(authNotice);
  setFormBusy(loginForm, true);
  try {
    const { user } = await request('/api/login', {
      method: 'POST',
      body: JSON.stringify(serializeForm(loginForm)),
    });
    await openDashboard(user);
  } catch (error) {
    showNotice(authNotice, error.message, true);
  } finally {
    setFormBusy(loginForm, false);
  }
});

registerForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearNotice(authNotice);
  setFormBusy(registerForm, true);
  const values = serializeForm(registerForm);
  values.telefono = values.rol === 'medico' ? values.telefono_medico : values.telefono;
  delete values.telefono_medico;
  try {
    const { user } = await request('/api/register', {
      method: 'POST',
      body: JSON.stringify(values),
    });
    await openDashboard(user);
  } catch (error) {
    showNotice(authNotice, error.message, true);
  } finally {
    setFormBusy(registerForm, false);
  }
});

document.querySelector('#booking-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  setFormBusy(form, true);
  clearNotice(dashboardNotice);
  try {
    await request('/api/citas', {
      method: 'POST',
      body: JSON.stringify(serializeForm(form)),
    });
    form.reset();
    showNotice(dashboardNotice, 'Tu solicitud fue enviada al médico.');
    await loadPatientDashboard();
  } catch (error) {
    showNotice(dashboardNotice, error.message, true);
  } finally {
    setFormBusy(form, false);
  }
});

document.querySelector('#logout-button').addEventListener('click', async () => {
  try {
    await request('/api/logout', { method: 'POST', body: '{}' });
    showAuth();
    activateAuthTab('login');
  } catch (error) {
    showNotice(dashboardNotice, error.message, true);
  }
});

document.addEventListener('submit', async (event) => {
  const form = event.target.closest('[data-reschedule-id]');
  if (!form) return;
  event.preventDefault();
  setFormBusy(form, true);
  clearNotice(dashboardNotice);
  try {
    await request(`/api/citas/${encodeURIComponent(form.dataset.rescheduleId)}/modificacion`, {
      method: 'POST',
      body: JSON.stringify(serializeForm(form)),
    });
    showNotice(dashboardNotice, 'Tu solicitud de cambio fue enviada al médico.');
    await loadPatientDashboard();
  } catch (error) {
    showNotice(dashboardNotice, error.message, true);
  } finally {
    setFormBusy(form, false);
  }
});

document.addEventListener('click', async (event) => {
  const dayButton = event.target.closest('[data-doctor-date]');
  const weekButton = event.target.closest('[data-doctor-week]');
  if (dayButton) {
    doctorSelectedDate = dayButton.dataset.doctorDate;
    renderDoctorAgenda();
    return;
  }
  if (weekButton) {
    const weekdayOffset = Math.round(
      (dateFromKey(doctorSelectedDate) - doctorWeekStart) / (24 * 60 * 60 * 1000),
    );
    doctorWeekStart = addDays(doctorWeekStart, Number(weekButton.dataset.doctorWeek) * 7);
    doctorSelectedDate = dateKey(addDays(doctorWeekStart, weekdayOffset));
    renderDoctorAgenda();
    return;
  }

  const appointmentButton = event.target.closest('[data-appointment-action]');
  const modificationButton = event.target.closest('[data-modification-action]');
  const cancelButton = event.target.closest('[data-cancel-id]');
  if (!appointmentButton && !modificationButton && !cancelButton) return;
  const button = appointmentButton || modificationButton || cancelButton;
  button.disabled = true;
  clearNotice(dashboardNotice);
  try {
    if (appointmentButton) {
      await request(`/api/citas/${encodeURIComponent(button.dataset.id)}/decision`, {
        method: 'PATCH',
        body: JSON.stringify({ accion: button.dataset.appointmentAction }),
      });
      await loadDoctorDashboard();
    } else if (modificationButton) {
      await request(`/api/modificaciones/${encodeURIComponent(button.dataset.id)}/decision`, {
        method: 'PATCH',
        body: JSON.stringify({ accion: button.dataset.modificationAction }),
      });
      await loadDoctorDashboard();
    } else {
      await request(`/api/citas/${encodeURIComponent(button.dataset.cancelId)}/cancelar`, {
        method: 'PATCH',
        body: '{}',
      });
      await loadPatientDashboard();
    }
    showNotice(dashboardNotice, 'Los cambios se guardaron correctamente.');
  } catch (error) {
    showNotice(dashboardNotice, error.message, true);
    button.disabled = false;
  }
});

const now = new Date();
const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
document.querySelector('#booking-form [name="fecha"]').min = today;

request('/api/me')
  .then(({ user }) => openDashboard(user))
  .catch(() => showAuth());
