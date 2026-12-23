/* 茶语 · 应用交互层 */
(function () {
  const D = window.TEA_DATA;
  const E = window.TEA_ENGINE;
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pick = arr => arr[Math.floor(Math.random() * arr.length)];
  const STORE_KEY = 'chayu_state_v1';
  const BOND_KEY = 'chayu_bond_v1';
  const BOND_LEVELS = [
    { at: 0, name: '初识' }, { at: 20, name: '茶友' },
    { at: 50, name: '知音' }, { at: 85, name: '一盏知心' }
  ];

  const state = {
    messages: [],
    ctx: { lastTea: null, lastCategory: null, lastIntent: null, turn: 0 },
    prefs: [],
    visited: [],
    atlasFilter: 'all',
    busy: false,
    recognition: null,
    listening: false,
    bond: 0,
    soundOn: true,
    sayTimer: null,
    actTimer: null,
    idleTimer: null
  };

  const timer = { tea: '', total: 90, remain: 90, running: false, id: null };
  const CIRC = 2 * Math.PI * 88;

  function loadState() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (raw) {
        const s = JSON.parse(raw);
        state.messages = Array.isArray(s.messages) ? s.messages : [];
        state.ctx = s.ctx || state.ctx;
        state.prefs = Array.isArray(s.prefs) ? s.prefs : [];
        state.visited = Array.isArray(s.visited) ? s.visited : [];
      }
    } catch (e) { /* 隐私模式不可用时忽略 */ }
    if (!state.messages.length) {
      const intro = E.reply('你好', state.ctx);
      state.messages.push({ role: 'assistant', text: intro.text, cards: intro.cards, suggestions: intro.suggestions, time: nowTime() });
      state.ctx = { lastTea: intro.lastTea, lastCategory: intro.lastCategory, lastIntent: intro.lastIntent, turn: 0 };
    }
  }
  function saveState() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({
        messages: state.messages.slice(-80), ctx: state.ctx, prefs: state.prefs, visited: state.visited
      }));
    } catch (e) { /* ignore */ }
  }
  function nowTime() {
    const d = new Date();
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }

  function toast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toast.t);
    toast.t = setTimeout(() => el.classList.remove('show'), 2600);
  }

  /* ---------- 吉祥物舞台 ---------- */
  const EXPR_BY_MOOD = {
    happy: 'expr-happy', cozy: 'expr-cozy', proud: 'expr-proud',
    curious: 'expr-curious', thinking: 'expr-thinking', sleepy: 'expr-sleepy', shy: 'expr-shy'
  };
  const EXPR_CLASSES = Object.values(EXPR_BY_MOOD);
  function setExpression(mood) {
    const img = $('mascot-img');
    if (!img) return;
    EXPR_CLASSES.forEach(c => img.classList.remove(c));
    let chosen = EXPR_BY_MOOD[mood];
    if (img.classList.contains('act-shy') || img.classList.contains('act-hide')) chosen = 'expr-shy';
    else if (img.classList.contains('act-surprise')) chosen = 'expr-curious';
    else if (img.classList.contains('act-nap')) chosen = 'expr-sleepy';
    if (chosen) img.classList.add(chosen);
  }
  function setMood(mood, text, holdMs) {
    clearTimeout(state.sayTimer);
    const wrap = $('mascot-wrap');
    const bubble = $('mascot-bubble');
    bubble.textContent = text || D.mascot.moods[mood] || D.mascot.moods.idle;
    $('status-line').textContent = '在线 · ' + bubble.textContent;
    setExpression(mood);
    wrap.classList.remove('thinking', 'reply');
    if (mood === 'thinking') wrap.classList.add('thinking');
    else if (!ACT_CLASSES.some(c => $('mascot-img').classList.contains(c))) {
      void wrap.offsetWidth;
      wrap.classList.add('reply');
      setTimeout(() => wrap.classList.remove('reply'), 600);
    }
    if (holdMs) state.sayTimer = setTimeout(() => setMood('idle'), holdMs);
  }
  function toggleStage(force) {
    const stage = $('mascot-stage');
    const collapsed = force === undefined ? !stage.classList.contains('collapsed') : force;
    stage.classList.toggle('collapsed', collapsed);
  }

  /* ---------- 卡片渲染 ---------- */
  function factsGrid(pairs) {
    return '<div class="facts">' + pairs.map(([k, v]) =>
      `<div class="fact"><b>${esc(k)}</b><span>${esc(v)}</span></div>`).join('') + '</div>';
  }
  function brewInner(c) {
    return `
      <div class="brew-grid">
        <div class="brew-item"><label>水温</label><strong>${esc(c.temp)}</strong></div>
        <div class="brew-item"><label>投茶 / 茶水比</label><strong>${esc(c.ratio)}</strong></div>
        <div class="brew-item"><label>器具</label><strong>${esc(c.vessel)}</strong></div>
        <div class="brew-item"><label>出汤 / 浸泡</label><strong>${esc(c.steep)}</strong></div>
      </div>
      <div class="brew-tip">${esc(c.tip)}</div>
      <button class="card-action" data-act="timer" data-tea="${esc(c.title.replace(' · 冲泡小笺', ''))}">开始泡茶计时 →</button>`;
  }

  function renderCard(c) {
    switch (c.type) {
      case 'welcome':
        return `<div class="card welcome-card">
          <div class="card-head"><span class="card-title">茶小灵 · 茶事小友</span><span class="card-sub">一芽一叶</span></div>
          <div class="motto">「${esc(c.motto)}」</div>
          ${c.bio ? `<p class="card-desc">${esc(c.bio)}</p>` : ''}
          <div class="tags">${(c.traits || []).map(t => `<span class="tag">${esc(t)}</span>`).join('')}</div>
        </div>`;
      case 'tea':
        return `<div class="card tea-card">
          <div class="tea-head">
            <div class="tea-seal">${esc(c.title.slice(0, 1))}</div>
            <div><div class="card-title">${esc(c.title)}</div><div class="card-sub">${esc(c.subtitle)}</div></div>
          </div>
          ${factsGrid([['汤色', c.soup], ['香气', c.aroma], ['滋味', c.taste]])}
          <p class="card-desc">${esc(c.desc)}</p>
          ${c.story ? `<div class="card-story">典故 · ${esc(c.story)}</div>` : ''}
          <div class="tags">${(c.tags || []).map(t => `<span class="tag">${esc(t)}</span>`).join('')}</div>
          ${c.action ? `<button class="card-action" data-act="ask" data-q="${esc(c.title)}怎么泡？">看冲泡参数 →</button>` : ''}
        </div>`;
      case 'brew':
        return `<div class="card brew-card">
          <div class="card-head"><span class="card-title">${esc(c.title)}</span><span class="card-sub">泡茶小笺</span></div>
          ${brewInner(c)}
        </div>`;
      case 'category-detail':
        return `<div class="card tea-card">
          <div class="tea-head">
            <div class="tea-seal" style="background:${esc(c.color)}">${esc(c.title.slice(0, 1))}</div>
            <div><div class="card-title">${esc(c.title)}</div><div class="card-sub">${esc(c.subtitle)}</div></div>
          </div>
          ${factsGrid([['汤色', c.soup], ['香气', c.aroma], ['滋味', c.taste], ['茶性', c.nature], ['关键工艺', c.key], ['代表茶', c.examples.slice(0, 3).join('、')]])}
          <p class="card-desc">${esc(c.desc)}</p>
          <div class="card-story">小灵提醒 · ${esc(c.tip)}</div>
          ${c.brew ? `<div style="margin-top:10px"><div class="card-head"><span class="card-title" style="font-size:13px">冲泡参考</span></div>${brewInner(c.brew)}</div>` : ''}
          <div class="tags">${c.examples.map(t => `<button class="tag" style="cursor:pointer" data-act="ask" data-q="${esc(t)}怎么泡？">${esc(t)}</button>`).join('')}</div>
        </div>`;
      case 'compare':
        return `<div class="card">
          <div class="card-head"><span class="card-title">${esc(c.title)}</span><span class="card-sub">一目了然</span></div>
          <div class="compare-heads">
            <div class="compare-name" style="background:${esc(c.left.color)}22">${esc(c.left.name)}<small>${esc(c.left.sub)}</small></div>
            <div class="compare-vs">对</div>
            <div class="compare-name" style="background:${esc(c.right.color)}22">${esc(c.right.name)}<small>${esc(c.right.sub)}</small></div>
          </div>
          ${c.rows.map(r => `<div class="compare-row"><div>${esc(r[1])}</div><div class="k">${esc(r[0])}</div><div>${esc(r[2])}</div></div>`).join('')}
        </div>`;
      case 'poem':
        return `<div class="card poem-card">
          <div class="card-head"><span class="card-title">${esc(c.title)}</span><span class="card-sub">茶诗</span></div>
          <div class="poem-lines">${c.lines.map(l => esc(l)).join('<br>')}</div>
          <div class="poem-author">—— ${esc(c.author)}</div>
          <div class="poem-note">${esc(c.note)}</div>
        </div>`;
      case 'categories':
        return `<div class="card">
          <div class="card-head"><span class="card-title">${esc(c.title)}</span><span class="card-sub">点一类细看</span></div>
          <div class="cat-grid">${c.items.map(i => `
            <button class="cat-tile" data-act="ask" data-q="${esc(i.name)}有什么特点？">
              <b><span class="dot" style="background:${esc(i.color)}"></span>${esc(i.name)}</b>
              <small>${esc(i.ferment)} · ${esc(i.soup)}</small>
              <em>${esc(i.examples.join('、'))}</em>
            </button>`).join('')}</div>
        </div>`;
      case 'list':
        return `<div class="card list-card">
          <div class="card-head"><span class="card-title">${esc(c.title)}</span><span class="card-sub">${c.items.length} 条</span></div>
          ${c.items.map(i => `<div class="item ${i.highlight ? 'highlight' : ''}">
            <h4>${i.title ? esc(i.title) : ''}${i.sub ? `<span class="item-sub">${esc(i.sub)}</span>` : ''}</h4>
            <p>${esc(i.text)}</p>
          </div>`).join('')}
        </div>`;
      case 'steps':
        return `<div class="card list-card">
          <div class="card-head"><span class="card-title">${esc(c.title)}</span><span class="card-sub">慢慢来</span></div>
          ${c.items.map(i => `<div class="item">
            <h4><span class="step-num">${esc(i.step)}</span>${esc(i.title)}</h4>
            <p>${esc(i.text)}</p>
          </div>`).join('')}
        </div>`;
      case 'quote':
        return `<div class="card quote-card">${esc(c.text)}</div>`;
      default:
        return '';
    }
  }

  function renderMessages() {
    const list = $('chat-list');
    list.innerHTML = '<div class="day-divider"><span>今日茶席</span></div>' + state.messages.map((m, idx) => {
      const isUser = m.role === 'user';
      const meta = isUser ? '我' : '茶小灵' + ' · ' + esc(m.time);
      const cards = (m.cards || []).map(renderCard).join('');
      const isLast = idx === state.messages.length - 1 && !isUser;
      const sug = isLast && m.suggestions && m.suggestions.length
        ? `<div class="suggestions">${m.suggestions.map(s => `<button class="suggestion-chip" data-act="ask" data-q="${esc(s)}">${esc(s)}</button>`).join('')}</div>`
        : '';
      return `<div class="msg ${isUser ? 'user' : ''}">
        ${isUser
          ? '<div class="msg-avatar user-avatar">客</div>'
          : '<div class="msg-avatar"><img src="assets/mascot.png" alt="茶小灵"></div>'}
        <div class="msg-body">
          <div class="msg-meta">${meta}</div>
          ${m.text ? `<div class="bubble">${esc(m.text)}</div>` : ''}
          ${cards}
          ${sug}
        </div>
      </div>`;
    }).join('');
    scrollBottom();
  }
  function scrollBottom() {
    const el = $('chat-scroll');
    el.scrollTop = el.scrollHeight;
  }

  /* ---------- 发送消息 ---------- */
  function send(raw) {
    if (state.busy) return;
    const text = String(raw || '').trim();
    if (!text) return;
    state.busy = true;
    $('btn-send').disabled = true;
    wake();
    toggleStage(true);

    const display = text;
    let engineInput = text;
    // 注入用户偏好（仅泛泛求推荐时）
    if (state.prefs.length && /推荐|喝什么|来一款|选什么/.test(text) && !/暖胃|清爽|花香|甜柔|浓醇|提神|冬天|夏天|春天|秋天/.test(text)) {
      engineInput = text + ' ' + state.prefs.join('');
    }

    state.messages.push({ role: 'user', text: display, cards: [], suggestions: [], time: nowTime() });
    renderMessages();
    $('input').value = '';
    autoResize();
    setMood('thinking', '让小灵拨开茶叶想一想…');

    const delay = 520 + Math.min(450, text.length * 18);
    setTimeout(() => {
      const r = E.reply(engineInput, state.ctx);
      state.ctx = { lastTea: r.lastTea, lastCategory: r.lastCategory, lastIntent: r.lastIntent, turn: state.ctx.turn + 1 };
      if (r.lastTea && !state.visited.includes(r.lastTea)) state.visited.push(r.lastTea);
      state.messages.push({ role: 'assistant', text: r.text, cards: r.cards, suggestions: r.suggestions, time: nowTime() });
      setMood(r.mood);
      playActionForMood(r.mood);
      renderMessages();
      saveState();
      renderMe();
      state.busy = false;
      $('btn-send').disabled = false;
    }, delay);
  }

  function autoResize() {
    const el = $('input');
    el.style.height = 'auto';
    el.style.height = Math.min(76, el.scrollHeight) + 'px';
  }

  /* ---------- 茶典 ---------- */
  function renderAtlas() {
    const filters = $('atlas-filters');
    const opts = [{ id: 'all', name: '全部茶' }].concat(D.categories.map(c => ({ id: c.id, name: c.name })));
    filters.innerHTML = opts.map(o => `<button class="filter-chip ${state.atlasFilter === o.id ? 'active' : ''}" data-filter="${o.id}">${esc(o.name)}</button>`).join('');

    const container = $('atlas-content');
    if (state.atlasFilter === 'all') {
      container.innerHTML = D.categories.map(c => `
        <div class="atlas-intro">
          <h4><span class="dot" style="display:inline-block;width:9px;height:9px;border-radius:50%;background:${esc(c.color)};margin-right:6px"></span>${esc(c.name)} · ${esc(c.ferment)}</h4>
          <p>${esc(c.desc)}</p>
          <div class="tags"><button class="tag" style="cursor:pointer" data-act="ask" data-q="${esc(c.name)}有什么特点？">了解这一类 →</button></div>
        </div>`).join('');
    } else {
      const cat = D.categories.find(c => c.id === state.atlasFilter);
      const teas = D.teas.filter(t => t.category.includes(cat.name.replace('（乌龙茶）', '')) || (cat.id === 'dark' && t.category.includes('普洱')));
      container.innerHTML = `<div class="atlas-intro"><h4>${esc(cat.name)} · ${esc(cat.ferment)}</h4><p>${esc(cat.desc)}</p></div>` +
        teas.map(t => `<button class="tea-entry" data-act="ask" data-q="${esc(t.name)}怎么泡？">
          <span class="seal-sm" style="background:${esc(cat.color)}">${esc(t.name.slice(0, 1))}</span>
          <span class="info"><b>${esc(t.name)}</b><small>${esc(t.origin)} · ${esc(t.aroma)}</small></span>
          <span class="arrow">›</span>
        </button>`).join('');
    }
  }

  /* ---------- 泡茶计时 ---------- */
  function parseSec(str) {
    const m = String(str || '').match(/(\d+)\s*(分钟|分|秒)/);
    if (!m) return 90;
    return m[2].includes('分') ? parseInt(m[1], 10) * 60 : parseInt(m[1], 10);
  }
  function initTimer() {
    const sel = $('timer-tea');
    sel.innerHTML = D.teas.map(t => `<option value="${esc(t.name)}">${esc(t.name)}（${esc(t.category)}）</option>`).join('');
    sel.addEventListener('change', () => loadTimerTea(sel.value));
    loadTimerTea('西湖龙井');
    $('btn-timer-toggle').addEventListener('click', toggleTimer);
    $('btn-timer-reset').addEventListener('click', () => { stopTimer(); timer.remain = timer.total; drawTimer(); $('btn-timer-toggle').textContent = '开始冲泡'; });
  }
  function loadTimerTea(name) {
    stopTimer();
    const t = D.teas.find(x => x.name === name) || D.teas[0];
    timer.tea = t.name;
    timer.total = Math.max(10, parseSec(t.steep));
    timer.remain = timer.total;
    $('timer-tea').value = t.name;
    $('timer-temp').textContent = t.temp;
    $('timer-ratio').textContent = t.ratio;
    $('timer-vessel').textContent = t.vessel;
    $('timer-tip').textContent = (D.categories.find(c => t.category.includes(c.name.replace('（乌龙茶）', ''))) || {}).tip || '出汤后趁热闻香，稍晾再入口，回甘更清晰。';
    $('btn-timer-toggle').textContent = '开始冲泡';
    drawTimer();
  }
  function drawTimer() {
    const m = Math.floor(timer.remain / 60), s = timer.remain % 60;
    $('timer-time').textContent = String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
    $('timer-fg').style.strokeDashoffset = CIRC * (1 - timer.remain / timer.total);
    $('timer-label').textContent = timer.running ? '静候茶汤…' : (timer.remain === 0 ? '茶汤已成' : '静候茶汤');
  }
  function toggleTimer() {
    if (timer.running) { stopTimer(); $('btn-timer-toggle').textContent = '继续冲泡'; return; }
    if (timer.remain <= 0) timer.remain = timer.total;
    timer.running = true;
    $('btn-timer-toggle').textContent = '暂停';
    drawTimer();
    timer.id = setInterval(() => {
      timer.remain--;
      drawTimer();
      if (timer.remain <= 0) {
        stopTimer();
        $('btn-timer-toggle').textContent = '再泡一盏';
        chime();
        setMood('happy', `${timer.tea}泡好啦，趁热品饮～`);
        toast(`${timer.tea} · 茶汤好了，趁热闻香`);
        state.messages.push({ role: 'assistant', text: `叮～${timer.tea}的时间到啦！小灵替你看着火候呢，趁热闻一闻盖香，稍晾再小口品饮吧。`, cards: [], suggestions: [], time: nowTime() });
        renderMessages(); saveState();
      }
    }, 1000);
  }
  function stopTimer() { if (timer.id) clearInterval(timer.id); timer.id = null; timer.running = false; }
  function chime() {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      [0, 0.18, 0.36].forEach((d, i) => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'sine'; o.frequency.value = [523.25, 659.25, 783.99][i];
        g.gain.setValueAtTime(0.0001, ctx.currentTime + d);
        g.gain.exponentialRampToValueAtTime(0.09, ctx.currentTime + d + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + d + 0.5);
        o.connect(g); g.connect(ctx.destination);
        o.start(ctx.currentTime + d); o.stop(ctx.currentTime + d + 0.55);
      });
    } catch (e) { /* ignore */ }
  }

  /* ---------- 我的 ---------- */
  const PREFS = ['暖胃', '清爽', '花香', '甜柔', '浓醇', '提神'];
  function renderMe() {
    const userTurns = state.messages.filter(m => m.role === 'user').length;
    $('me-content').innerHTML = `
      <div class="profile-card">
        <div class="profile-img"><img src="assets/mascot.png" alt="茶小灵"></div>
        <div class="profile-text">
          <h4>${esc(D.mascot.name)}</h4>
          <div class="role">${esc(D.mascot.title)}</div>
          <p>${esc(D.mascot.bio)}</p>
        </div>
      </div>
      <div class="stats-grid">
        <div class="stat-box"><b style="font-size:17px">${esc(bondLevel(state.bond).name)}</b><span>茶缘 · ${state.bond}%</span></div>
        <div class="stat-box"><b>${userTurns}</b><span>茶话轮次</span></div>
        <div class="stat-box"><b>${D.teas.length}</b><span>名茶收录</span></div>
        <div class="stat-box"><b>${state.visited.length}</b><span>聊过的茶</span></div>
      </div>
      <div class="pref-card">
        <h4>我的口味偏好</h4>
        <div class="pref-options">${PREFS.map(p => `<button class="pref-chip ${state.prefs.includes(p) ? 'active' : ''}" data-pref="${p}">${p}</button>`).join('')}</div>
        <p class="card-desc">选中后，泛泛问「推荐一款茶」时小灵会优先考虑这些口味。</p>
      </div>
      <div class="about-card">
        <h4>关于茶语</h4>
        <p>茶小灵由本地茶文化知识库与对话引擎驱动，覆盖六大茶类、${D.teas.length} 款名茶、冲泡参数、茶礼典故、茶诗与四时饮茶，无需联网即可陪你聊茶。</p>
        <p>可以直接摸摸茶芽、轻抚它、点茶盏请它喝茶，长按会打盹，连点五次还有小彩蛋；「更多动作」里藏着奉茶、斟茶、闻香、茶舞等十余种动作，闲下来它也会自己舒展摇摆。互动会累积「茶缘」，记录与偏好仅保存在本机浏览器，不会上传。</p>
        <p>茶饮建议仅供文化参考，不涉及医疗诊断；特殊体质请遵医嘱。</p>
      </div>
      <button class="danger-btn" id="btn-clear">清空对话记录</button>`;
  }

  /* ---------- 导航 ---------- */
  function switchTab(name) {
    ['chat', 'atlas', 'timer', 'me'].forEach(t => $('screen-' + t).classList.toggle('hidden', t !== name));
    document.querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b.dataset.tab === name));
    if (name === 'atlas') renderAtlas();
    if (name === 'me') renderMe();
    if (name === 'chat') scrollBottom();
  }

  /* ---------- 事件绑定 ---------- */
  function bind() {
    $('btn-send').addEventListener('click', () => send($('input').value));
    $('input').addEventListener('input', autoResize);
    $('input').addEventListener('keydown', e => {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send($('input').value); }
    });
    $('btn-toggle-stage').addEventListener('click', () => toggleStage());
    $('btn-new-chat').addEventListener('click', () => {
      state.messages = [];
      state.ctx = { lastTea: null, lastCategory: null, lastIntent: null, turn: 0 };
      const intro = E.reply('你好', state.ctx);
      state.messages.push({ role: 'assistant', text: intro.text, cards: intro.cards, suggestions: intro.suggestions, time: nowTime() });
      toggleStage(false);
      renderMessages(); saveState(); setMood('happy');
      switchTab('chat');
      toast('已开启新的一席茶');
    });
    $('btn-quick-atlas').addEventListener('click', () => switchTab('atlas'));

    $('topics').innerHTML = D.quickTopics.map(q => `<button class="topic" data-q="${esc(q)}">${esc(q)}</button>`).join('');
    document.addEventListener('click', e => {
      const ask = e.target.closest('[data-act="ask"], .topic, .suggestion-chip, .cat-tile, .tea-entry, .tag[data-act]');
      if (ask) {
        const q = ask.dataset.q;
        if (q) { switchTab('chat'); send(q); }
        return;
      }
      const tm = e.target.closest('[data-act="timer"]');
      if (tm) {
        const tea = tm.dataset.tea;
        loadTimerTea(tea);
        switchTab('timer');
        toast(`已载入「${tea}」的冲泡火候`);
        return;
      }
      const f = e.target.closest('[data-filter]');
      if (f) { state.atlasFilter = f.dataset.filter; renderAtlas(); return; }
      const p = e.target.closest('[data-pref]');
      if (p) {
        const v = p.dataset.pref;
        state.prefs = state.prefs.includes(v) ? state.prefs.filter(x => x !== v) : state.prefs.concat(v);
        saveState(); renderMe();
        return;
      }
      if (e.target.id === 'btn-clear') {
        state.messages = [];
        state.ctx = { lastTea: null, lastCategory: null, lastIntent: null, turn: 0 };
        const intro = E.reply('你好', state.ctx);
        state.messages.push({ role: 'assistant', text: intro.text, cards: intro.cards, suggestions: intro.suggestions, time: nowTime() });
        saveState(); renderMessages(); renderMe(); toast('对话记录已清空');
      }
    });

    document.querySelectorAll('.tab').forEach(b => b.addEventListener('click', () => switchTab(b.dataset.tab)));
    $('btn-mic').addEventListener('click', toggleMic);
    initInteract();
  }

  function toggleMic() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { toast('当前浏览器暂不支持语音输入，直接打字聊聊吧～'); return; }
    if (state.listening && state.recognition) { state.recognition.stop(); return; }
    const rec = new SR();
    rec.lang = 'zh-CN'; rec.interimResults = false; rec.maxAlternatives = 1;
    rec.onstart = () => { state.listening = true; $('btn-mic').classList.add('active'); setMood('curious', '小灵听着呢，请慢慢说～'); };
    rec.onresult = e => { const t = e.results[0][0].transcript; $('input').value = t; send(t); };
    rec.onerror = () => toast('没有听清，可以再试一次或直接输入');
    rec.onend = () => { state.listening = false; $('btn-mic').classList.remove('active'); };
    state.recognition = rec;
    try { rec.start(); } catch (e) { toast('语音服务启动失败'); }
  }

  /* ---------- 吉祥物互动系统 ---------- */
  const FEED_TEAS = [
    { name: '西湖龙井', cat: '绿茶', say: '鲜！这一口像把整个春天含在嘴里，芽头都精神啦～' },
    { name: '白牡丹', cat: '白茶', say: '清清甜甜的，毫香软软的，最是舒服～' },
    { name: '铁观音', cat: '乌龙', say: '兰花香一上来，小灵的观音韵都醒咯！' },
    { name: '正山小种', cat: '红茶', say: '桂圆汤似的暖，还带一丝松烟香，好温柔～' },
    { name: '普洱熟茶', cat: '黑茶', say: '唔……绵滑温热，像围炉听雨，整个人都松下来啦。' },
    { name: '寿眉', cat: '白茶', say: '煮出来的枣香最勾人，冬天来一壶准没错～' }
  ];
  const ACT_CLASSES = [
    'act-pet', 'act-wave', 'act-nod', 'act-shy', 'act-bounce', 'act-drink', 'act-nap', 'act-spin',
    'act-serve', 'act-dance', 'act-stretch', 'act-smell', 'act-think', 'act-clap',
    'act-surprise', 'act-shake', 'act-pour', 'act-hide'
  ];
  const MORE_ACTS = [
    { id: 'serve', ico: '盏', name: '奉茶', say: '客来敬茶，这盏请您慢用～', mood: 'cozy', particles: ['❧', '✦'], tone: 'wave', bond: 2 },
    { id: 'pour', ico: '注', name: '斟茶', say: '关公巡城，韩信点兵，茶汤要匀才得体哦～', mood: 'proud', particles: ['❧', '·'], tone: 'drink', bond: 2 },
    { id: 'smell', ico: '香', name: '闻茶香', say: '嗯…先闻盖香，再小口啜饮，这才是一盏茶的讲究。', mood: 'cozy', particles: ['❧', '♪'], tone: 'pet', bond: 2 },
    { id: 'shake', ico: '芽', name: '摇茶芽', say: '风来啦，茶芽抖一抖，清新得很～', mood: 'happy', particles: ['❧'], tone: 'tap', bond: 2 },
    { id: 'dance', ico: '舞', name: '茶舞', say: '啦啦～跟着水沸的节拍摇起来！', mood: 'happy', particles: ['♪', '✦'], tone: 'level', bond: 3 },
    { id: 'stretch', ico: '伸', name: '伸懒腰', say: '呼——舒展一下，连茶气都顺了～', mood: 'cozy', particles: ['✦'], tone: 'nap', bond: 2 },
    { id: 'think', ico: '思', name: '托腮想', say: '让小灵捻着茶芽，慢慢想一想…', mood: 'curious', particles: ['✦', '?'], tone: 'tap', bond: 1 },
    { id: 'clap', ico: '赞', name: '拍手叫好', say: '好呀好呀！这一问真妙～', mood: 'happy', particles: ['✦', '♪'], tone: 'pet', bond: 2 },
    { id: 'surprise', ico: '喜', name: '惊喜跳', say: '呀！竟有这等茶事喜讯～', mood: 'happy', particles: ['✦', '❧', '♡'], tone: 'level', bond: 3 },
    { id: 'hide', ico: '躲', name: '躲猫猫', say: '唔…小灵先躲一下下，别找不见我呀～', mood: 'curious', particles: ['♡'], tone: 'spin', bond: 2 },
    { id: 'chat', ico: '话', name: '聊茶事', say: '那小灵先起个头～', mood: 'happy', particles: ['✦'], tone: 'wave', bond: 0 }
  ];
  const PARTICLE_COLORS = ['#3d6e54', '#c39855', '#b45d42', '#7fa878', '#e0b96e'];
  let audioCtx = null;

  function bondLevel(v) {
    let cur = BOND_LEVELS[0];
    for (const l of BOND_LEVELS) if (v >= l.at) cur = l;
    return cur;
  }
  function loadBond() {
    try {
      const b = JSON.parse(localStorage.getItem(BOND_KEY) || '{}');
      state.bond = Math.max(0, Math.min(100, Number(b.bond) || 0));
      state.soundOn = b.soundOn !== false;
    } catch (e) { /* ignore */ }
  }
  function saveBond() {
    try { localStorage.setItem(BOND_KEY, JSON.stringify({ bond: state.bond, soundOn: state.soundOn })); } catch (e) { /* ignore */ }
  }
  function updateBondUI() {
    const lv = bondLevel(state.bond);
    $('bond-label').textContent = '茶缘 · ' + lv.name;
    $('bond-fill').style.width = state.bond + '%';
    $('btn-sound').classList.toggle('muted', !state.soundOn);
    $('btn-sound').title = state.soundOn ? '关闭互动音效' : '开启互动音效';
  }
  function addBond(n) {
    const before = bondLevel(state.bond).name;
    state.bond = Math.min(100, state.bond + n);
    const after = bondLevel(state.bond).name;
    updateBondUI(); saveBond();
    if (after !== before) {
      burst(['✦', '❧', '♡'], 14);
      playTone('level');
      toast('茶缘升级 · ' + after);
      say(`哇，我们已经是「${after}」啦！往后一盏茶，慢慢聊～`, 'happy', 4200);
    }
  }
  function playTone(type) {
    if (!state.soundOn) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      audioCtx = audioCtx || new AC();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const notes = {
        tap: [660], pet: [523, 659], drink: [392, 523, 587], wave: [587, 784],
        nap: [330, 262], level: [523, 659, 784, 1046], spin: [440, 554, 659]
      }[type] || [660];
      notes.forEach((f, i) => {
        const o = audioCtx.createOscillator(), g = audioCtx.createGain();
        const t = audioCtx.currentTime + i * 0.085;
        o.type = 'sine'; o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.032, t + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
        o.connect(g); g.connect(audioCtx.destination);
        o.start(t); o.stop(t + 0.18);
      });
    } catch (e) { /* ignore */ }
  }
  function act(cls, duration) {
    const img = $('mascot-img');
    $('mascot-wrap').classList.remove('reply');
    ACT_CLASSES.forEach(c => img.classList.remove(c));
    img.classList.remove('steam-boost');
    void img.offsetWidth;
    if (cls) img.classList.add(cls);
    clearTimeout(state.actTimer);
    if (duration && cls !== 'act-nap') {
      state.actTimer = setTimeout(() => img.classList.remove(cls), duration);
    }
  }
  function say(text, mood, hold) { setMood(mood || 'happy', text, hold || 3600); }
  function burst(symbols, count) {
    const box = $('particles'), wrap = $('mascot-wrap');
    const wr = wrap.getBoundingClientRect(), br = box.getBoundingClientRect();
    const list = Array.isArray(symbols) ? symbols : [symbols];
    for (let i = 0; i < count; i++) {
      const el = document.createElement('span');
      el.className = 'particle';
      el.textContent = list[i % list.length];
      el.style.left = (wr.left - br.left + wr.width * (0.18 + Math.random() * 0.64)) + 'px';
      el.style.top = (wr.top - br.top + wr.height * (0.14 + Math.random() * 0.6)) + 'px';
      el.style.setProperty('--dx', (Math.random() * 76 - 38) + 'px');
      el.style.setProperty('--dy', -(42 + Math.random() * 72) + 'px');
      el.style.setProperty('--rot', (Math.random() * 130 - 65) + 'deg');
      el.style.setProperty('--pd', (0.9 + Math.random() * 0.7) + 's');
      el.style.setProperty('--ps', (11 + Math.random() * 9) + 'px');
      el.style.setProperty('--pc', PARTICLE_COLORS[i % PARTICLE_COLORS.length]);
      box.appendChild(el);
      setTimeout(() => el.remove(), 1900);
    }
  }
  function wake() {
    $('mascot-wrap').classList.remove('napping');
    $('zzz').classList.remove('show');
    $('mascot-img').classList.remove('act-nap');
  }
  function openFeedSheet() { closeActSheet(); $('feed-sheet').classList.remove('hidden'); }
  function closeFeedSheet() { $('feed-sheet').classList.add('hidden'); }
  function openActSheet() { closeFeedSheet(); $('act-sheet').classList.remove('hidden'); }
  function closeActSheet() { $('act-sheet').classList.add('hidden'); }
  function highlightAct(name) {
    document.querySelectorAll('.act-btn').forEach(b => b.classList.toggle('active', b.dataset.mascotAct === name));
    setTimeout(() => document.querySelectorAll('.act-btn').forEach(b => b.classList.remove('active')), 550);
  }
  function doMascotAct(name) {
    closeFeedSheet(); closeActSheet();
    if (name !== 'nap') wake();
    highlightAct(name);
    const more = MORE_ACTS.find(a => a.id === name);
    if (more) {
      act(more.id === 'chat' ? 'act-bounce' : 'act-' + more.id, more.id === 'think' || more.id === 'hide' ? 1900 : 1500);
      burst(more.particles, 7); playTone(more.tone);
      if (more.id === 'chat') {
        const q = pick(D.quickTopics);
        toggleStage(true);
        say('那小灵先起个头：' + q, 'happy', 3600);
        send(q);
      } else {
        say(more.say, more.mood);
        addBond(more.bond);
      }
      resetIdleTimer();
      return;
    }
    switch (name) {
      case 'more':
        openActSheet();
        say('想看小灵耍哪一套？动作簿都摊开啦～', 'curious', 5000);
        break;
      case 'pet':
        act('act-pet', 1100); $('pet-hint').classList.add('glow');
        setTimeout(() => $('pet-hint').classList.remove('glow'), 950);
        burst(['♡', '❧'], 6); playTone('pet');
        say(pick(['嘿嘿，摸摸头最舒服啦～', '像春风拂过茶园，暖洋洋的。', '再摸一下，茶芽都要笑弯咯～']), 'happy');
        addBond(3);
        break;
      case 'wave':
        act('act-wave', 1200); burst(['✦', '♪'], 6); playTone('wave');
        say(pick(['你好呀～有什么茶事要小灵帮忙？', '嗨！这盏茶刚温好，一起聊聊？']), 'happy');
        addBond(2);
        break;
      case 'nap':
        $('mascot-wrap').classList.add('napping');
        $('zzz').classList.add('show');
        act('act-nap'); playTone('nap');
        say('呼……就眯一小会儿，茶可别凉了哟～', 'cozy', 4200);
        addBond(1);
        break;
      case 'feed':
        openFeedSheet();
        say('呀，要请小灵喝茶吗？挑一味吧～', 'curious', 5000);
        break;
      case 'sprout':
        act('act-nod', 900); burst(['❧', '✦'], 5); playTone('tap');
        say(pick(['哎呀，别揪我的茶芽～会痒的！', '这可是春日第一枚嫩芽，要轻轻的哟～']), 'curious');
        addBond(2);
        break;
      case 'face':
        act('act-shy', 1200); burst(['♡'], 5); playTone('pet');
        say(pick(['嘿嘿，被摸到脸颊啦…', '再戳就要害羞咯～', '脸颊热热的，像喝了口温红茶。']), 'happy');
        addBond(3);
        break;
      case 'cup':
        openFeedSheet();
        act('act-nod', 900); playTone('tap');
        say('这盏盖碗还温着呢，要不要换一味请小灵尝尝？', 'curious', 5000);
        break;
      case 'feet':
        act('act-bounce', 900); burst(['✦'], 4); playTone('tap');
        say('呀，踩到我的小布鞋啦！', 'curious');
        addBond(1);
        break;
      case 'spin':
        act('act-spin', 1100); burst(['✦', '❧', '♡'], 12); playTone('spin');
        say('好啦好啦，别戳啦，茶芽都要晃掉啦～', 'happy', 4000);
        addBond(2);
        break;
    }
    resetIdleTimer();
  }
  function playActionForMood(mood) {
    const map = {
      happy: ['act-bounce', 'act-clap', 'act-dance', 'act-surprise'],
      proud: ['act-serve', 'act-nod', 'act-pour'],
      cozy: ['act-smell', 'act-stretch'],
      curious: ['act-think', 'act-shake']
    };
    const list = map[mood];
    if (list) act(pick(list), 1500);
    resetIdleTimer();
  }
  function resetIdleTimer() {
    clearTimeout(state.idleTimer);
    state.idleTimer = setTimeout(() => {
      if (state.busy || $('mascot-stage').classList.contains('collapsed')) return;
      if (!$('feed-sheet').classList.contains('hidden') || !$('act-sheet').classList.contains('hidden')) return;
      if ($('mascot-wrap').classList.contains('napping')) return;
      const quiet = ['act-stretch', 'act-smell', 'act-shake', 'act-think', 'act-serve'];
      act(pick(quiet), 1600);
      burst(['❧', '✦'], 3);
      resetIdleTimer();
    }, 15000);
  }
  function feedTea(name) {
    const item = FEED_TEAS.find(t => t.name === name);
    if (!item) return;
    closeFeedSheet(); wake(); highlightAct('feed');
    act('act-drink', 1600);
    $('steam').classList.add('boost');
    $('mascot-img').classList.add('steam-boost');
    setTimeout(() => {
      $('steam').classList.remove('boost');
      $('mascot-img').classList.remove('steam-boost');
    }, 2400);
    burst(['❧', '✦', '♪'], 10); playTone('drink');
    say(item.say, 'happy', 4600);
    addBond(6);
    const r = E.reply(item.name + '怎么泡？', state.ctx);
    const brewCards = r.cards.filter(c => c.type === 'brew');
    state.messages.push({
      role: 'assistant',
      text: `（接过你递来的${item.name}，浅浅抿了一口）${item.say} 顺手把冲泡小笺也给你备好啦～`,
      cards: brewCards,
      suggestions: [`${item.name}适合什么季节？`, `${item.name}怎么存？`, '再请小灵喝一味'],
      time: nowTime()
    });
    renderMessages(); saveState(); renderMe();
  }
  function partFromPoint(e) {
    const r = $('mascot-wrap').getBoundingClientRect();
    const y = (e.clientY - r.top) / r.height;
    if (y < 0.26) return 'sprout';
    if (y < 0.52) return 'face';
    if (y < 0.76) return 'cup';
    return 'feet';
  }
  function initInteract() {
    loadBond(); updateBondUI();
    $('feed-options').innerHTML = FEED_TEAS.map(t =>
      `<button class="feed-opt" data-feed="${esc(t.name)}">${esc(t.name)}<small>${esc(t.cat)}</small></button>`).join('');
    $('act-options').innerHTML = MORE_ACTS.map(a =>
      `<button class="act-opt" data-mascot-act="${a.id}"><span class="ico">${a.ico}</span><span>${a.name}</span></button>`).join('');
    $('btn-sound').addEventListener('click', () => {
      state.soundOn = !state.soundOn;
      updateBondUI(); saveBond();
      if (state.soundOn) playTone('tap');
      toast(state.soundOn ? '互动音效已开启' : '互动音效已关闭');
    });
    $('feed-close').addEventListener('click', closeFeedSheet);
    $('act-close').addEventListener('click', closeActSheet);
    $('stage-caption').addEventListener('click', () => {
      if ($('mascot-stage').classList.contains('collapsed')) toggleStage(false);
      else doMascotAct('pet');
    });
    document.addEventListener('click', e => {
      const btn = e.target.closest('[data-mascot-act]');
      if (btn) { doMascotAct(btn.dataset.mascotAct); return; }
      const f = e.target.closest('[data-feed]');
      if (f) { feedTea(f.dataset.feed); return; }
    });

    const wrap = $('mascot-wrap');
    let pressing = false, startX = 0, startY = 0, dist = 0, petFired = false, longFired = false;
    let pressTimer = null, petCool = 0, clicks = [];

    wrap.addEventListener('pointerdown', e => {
      pressing = true; startX = e.clientX; startY = e.clientY; dist = 0; petFired = false; longFired = false;
      closeFeedSheet();
      try { wrap.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      clearTimeout(pressTimer);
      pressTimer = setTimeout(() => {
        if (pressing && dist < 12 && !petFired) { longFired = true; doMascotAct('nap'); }
      }, 900);
    });
    wrap.addEventListener('pointermove', e => {
      if (!pressing) return;
      dist += Math.hypot(e.clientX - startX, e.clientY - startY);
      startX = e.clientX; startY = e.clientY;
      if (dist > 110 && !petFired && Date.now() > petCool) {
        petFired = true; longFired = true; clearTimeout(pressTimer);
        petCool = Date.now() + 2500;
        doMascotAct('pet');
      }
    });
    wrap.addEventListener('pointerup', e => {
      pressing = false; clearTimeout(pressTimer);
      if (petFired || longFired) return;
      const now = Date.now();
      clicks = clicks.filter(t => now - t < 3000);
      clicks.push(now);
      if (clicks.length >= 5) { clicks = []; doMascotAct('spin'); return; }
      doMascotAct(partFromPoint(e));
    });
    wrap.addEventListener('pointercancel', () => { pressing = false; clearTimeout(pressTimer); });
    wrap.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); doMascotAct('pet'); }
    });
    initEyeTracking();
    resetIdleTimer();
  }
  function initEyeTracking() {
    const img = $('mascot-img');
    document.addEventListener('pointermove', e => {
      if ($('mascot-stage').classList.contains('collapsed')) return;
      const r = img.getBoundingClientRect();
      const cx = r.left + r.width * .5, cy = r.top + r.height * .41;
      const dx = Math.max(-1, Math.min(1, (e.clientX - cx) / (r.width * .9)));
      const dy = Math.max(-1, Math.min(1, (e.clientY - cy) / (r.height * .9)));
      img.style.setProperty('--px', (dx * 2.6).toFixed(2) + 'px');
      img.style.setProperty('--py', (dy * 2.2).toFixed(2) + 'px');
    });
  }

  function updateClock() {
    const d = new Date();
    $('clock').textContent = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }

  function init() {
    loadState();
    bind();
    initTimer();
    renderMessages();
    renderMe();
    setMood('idle', '点点我、摸摸头，或请我喝盏茶呀～');
    updateClock();
    setInterval(updateClock, 30000);
  }
  init();
})();
