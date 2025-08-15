
const LS_KEY = 'tasky_tasks_v1';
let tasks = [];
let editedTaskId = null;
let reminderCheckerInterval = null;

// DOM refs
const todayDateEl = document.getElementById('today-date');
const addTaskOpenBtn = document.getElementById('add-task-open');
const modal = document.getElementById('modal');
const modalClose = document.getElementById('modal-close');
const modalTitle = document.getElementById('modal-title');
const taskForm = document.getElementById('task-form');
const taskListEl = document.getElementById('task-list');
const taskCountEl = document.getElementById('task-count');
const categoryFilter = document.getElementById('category-filter');
const filterSearch = document.getElementById('filter-search');
const taskTitleInput = document.getElementById('task-title');
const taskDescInput = document.getElementById('task-desc');
const taskCategoryInput = document.getElementById('task-category');
const taskDueInput = document.getElementById('task-due');
const taskRemindInput = document.getElementById('task-remind');
const clearCompletedBtn = document.getElementById('clear-completed');

document.addEventListener('DOMContentLoaded', () => {
  showToday();
  loadTasks();
  render();
  bindUI();
  startReminderChecker();
 
  try {
    const a = document.getElementById('reminder-sound');
    a.src = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAESsAACJWAAACABAAZGF0YQAAAAA='; // tiny silent wav fallback
  } catch(e){}
});

function showToday(){
  const now = new Date();
  const opt = { weekday: 'short', month: 'short', day: 'numeric' };
  todayDateEl.textContent = now.toLocaleDateString(undefined, opt) + ' | ' + now.toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'});
}

// UI bindings
function bindUI(){
  addTaskOpenBtn.addEventListener('click', openNewTaskModal);
  modalClose.addEventListener('click', closeModal);
  document.getElementById('cancel-task').addEventListener('click', closeModal);

  taskForm.addEventListener('submit', (e) => {
    e.preventDefault();
    saveForm();
  });

  categoryFilter.addEventListener('change', render);
  filterSearch.addEventListener('input', render);
  clearCompletedBtn.addEventListener('click', clearCompleted);
  document.getElementById('start-timer').addEventListener('click', startFakeTimer);

  // search in header (project search) just filters tasks here
  document.getElementById('search').addEventListener('input', (e) => {
    filterSearch.value = e.target.value;
    render();
  });
}

// Modal
function openNewTaskModal(){
  editedTaskId = null;
  modal.setAttribute('aria-hidden', 'false');
  modalTitle.textContent = 'New Task';
  taskForm.reset();
  taskCategoryInput.value = '';
  taskRemindInput.checked = true;
  taskTitleInput.focus();
}

function openEditTaskModal(task){
  editedTaskId = task.id;
  modal.setAttribute('aria-hidden', 'false');
  modalTitle.textContent = 'Edit Task';
  taskTitleInput.value = task.title;
  taskDescInput.value = task.description || '';
  taskCategoryInput.value = task.category || '';
  taskDueInput.value = task.due ? formatForInput(new Date(task.due)) : '';
  taskRemindInput.checked = !!task.reminder;
}

function closeModal(){
  modal.setAttribute('aria-hidden', 'true');
  editedTaskId = null;
}

// Form save
function saveForm(){
  const title = taskTitleInput.value.trim();
  if(!title) return alert('Task needs a title');

  const obj = {
    title,
    description: taskDescInput.value.trim(),
    category: (taskCategoryInput.value || 'General').trim(),
    due: taskDueInput.value ? new Date(taskDueInput.value).toISOString() : null,
    reminder: !!taskRemindInput.checked,
    completed: false
  };

  if(editedTaskId){
    // update
    const idx = tasks.findIndex(t => t.id === editedTaskId);
    if(idx >= 0){
      tasks[idx] = {...tasks[idx], ...obj};
      tasks[idx].notified = false; // reset notification flag on edit
    }
  } else {
    const newTask = {
      id: 't_' + Date.now() + '_' + Math.floor(Math.random()*1000),
      createdAt: new Date().toISOString(),
      ...obj,
      notified: false
    };
    tasks.unshift(newTask);
  }

  saveTasks();
  render();
  closeModal();
}

// Storage
function loadTasks(){
  try {
    const raw = localStorage.getItem(LS_KEY);
    tasks = raw ? JSON.parse(raw) : [];
  } catch(e){
    tasks = [];
  }
  ensureCategories();
}

function saveTasks(){
  localStorage.setItem(LS_KEY, JSON.stringify(tasks));
  ensureCategories();
}

// Ensure categories populate filter select
function ensureCategories(){
  const cats = Array.from(new Set(tasks.map(t => t.category || 'General')));
  // keep default 'all'
  categoryFilter.innerHTML = `<option value="all">All Categories</option>`;
  cats.forEach(c => {
    const opt = document.createElement('option');
    opt.value = c;
    opt.textContent = c;
    categoryFilter.appendChild(opt);
  });
}

// Render list
function render(){
  // filters
  const cat = categoryFilter.value;
  const q = (filterSearch.value || '').trim().toLowerCase();

  const visible = tasks.filter(t => 
    (cat === 'all' || t.category === cat) &&
    (t.title.toLowerCase().includes(q) || (t.description||'').toLowerCase().includes(q))
  );

  taskListEl.innerHTML = '';
  if(visible.length === 0){
    taskListEl.innerHTML = `<div class="empty" style="padding:24px;color:var(--muted)">No tasks found — add a new task to get started.</div>`;
  } else {
    visible.forEach(t => {
      const li = document.createElement('li');
      li.className = 'task';
      li.innerHTML = `
        <div class="left">
          <input type="checkbox" class="toggle" ${t.completed ? 'checked' : ''} />
          <div>
            <div class="title">${escapeHtml(t.title)}</div>
            <div class="meta">${escapeHtml(t.category || '')}${t.due ? ' • Due: ' + new Date(t.due).toLocaleString() : ''}</div>
          </div>
        </div>
        <div class="actions">
          <button class="small-btn edit" title="Edit">✎</button>
          <button class="small-btn remind" title="Toggle Reminder">${t.reminder ? '🔔' : '🔕'}</button>
          <button class="small-btn delete" title="Delete">🗑</button>
        </div>
      `;
      // attach handlers
      li.querySelector('.toggle').addEventListener('change', (e) => {
        t.completed = e.target.checked;
        saveTasks(); render();
      });
      li.querySelector('.edit').addEventListener('click', () => openEditTaskModal(t));
      li.querySelector('.delete').addEventListener('click', () => {
        if(confirm('Delete this task?')) {
          tasks = tasks.filter(x => x.id !== t.id);
          saveTasks(); render();
        }
      });
      li.querySelector('.remind').addEventListener('click', () => {
        t.reminder = !t.reminder;
        t.notified = false;
        saveTasks(); render();
      });

      taskListEl.appendChild(li);
    });
  }

  const remaining = tasks.filter(t => !t.completed).length;
  taskCountEl.textContent = `${remaining} active · ${tasks.length} total`;
}

// Helpers
function escapeHtml(text){
  return text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
}

function formatForInput(date){
  // to yyyy-mm-ddThh:mm
  const pad = n => String(n).padStart(2,'0');
  return date.getFullYear() + '-' + pad(date.getMonth()+1) + '-' + pad(date.getDate()) + 'T' +
    pad(date.getHours()) + ':' + pad(date.getMinutes());
}

// Clear completed
function clearCompleted(){
  if(!confirm('Remove all completed tasks?')) return;
  tasks = tasks.filter(t => !t.completed);
  saveTasks(); render();
}

// Fake timer (just demo)
function startFakeTimer(){
  alert('Time tracker started (demo).');
}

/* REMINDERS
   - Ask Notification permission once
   - Check every 15 seconds for tasks with reminder set and due time <= now and not notified
*/
async function startReminderChecker(){
  if (!('Notification' in window)) return;
  if (Notification.permission === 'default') {
    try { await Notification.requestPermission(); } catch(e){}
  }
  if (reminderCheckerInterval) clearInterval(reminderCheckerInterval);
  reminderCheckerInterval = setInterval(checkReminders, 15000);
  // also check immediately
  checkReminders();
}

function checkReminders(){
  const now = new Date();
  tasks.forEach(t => {
    if (t.reminder && t.due && !t.notified && !t.completed){
      const due = new Date(t.due);
      // allow slight tolerance (trigger if due <= now + 1 minute)
      if (due <= new Date(now.getTime() + 60000)) {
        sendReminder(t);
      }
    }
  });
}

function sendReminder(task){
  // try Notification
  if (Notification.permission === 'granted'){
    try {
      const n = new Notification('Task Reminder', {
        body: task.title + (task.due ? ' — due ' + new Date(task.due).toLocaleString() : ''),
        tag: task.id,
        renotify: true,
      });
      n.onclick = () => window.focus();
    } catch(e){
      console.warn('notification error', e);
    }
  } else {
    // fallback in-page
    alert('Reminder: ' + task.title);
  }

  // sound (if exists)
  try {
    const a = document.getElementById('reminder-sound');
    a.currentTime = 0;
    a.play().catch(()=>{});
  } catch(e){}

  // mark notified
  const idx = tasks.findIndex(t => t.id === task.id);
  if (idx >= 0){
    tasks[idx].notified = true;
    saveTasks();
    render();
  }
}

// Utility: update time display every minute
setInterval(()=> {
  try { showToday(); } catch(e){}
}, 60000);



