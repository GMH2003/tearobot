/* 茶语 · 本地智能对话引擎（意图识别 + 实体抽取 + 上下文记忆 + 卡片生成） */
(function () {
  const D = window.TEA_DATA;

  const norm = s => String(s || '').toLowerCase().replace(/\s+/g, '');
  const has = (text, words) => words.some(w => text.includes(w));
  const pick = arr => arr[Math.floor(Math.random() * arr.length)];
  const uniq = arr => Array.from(new Set(arr));

  // 别名 -> 标准茶名
  const TEA_ALIAS = {
    '龙井': '西湖龙井', '西湖龙井': '西湖龙井', '明前龙井': '西湖龙井',
    '碧螺春': '碧螺春', '黄山毛峰': '黄山毛峰', '毛峰': '黄山毛峰',
    '信阳毛尖': '信阳毛尖', '毛尖': '信阳毛尖', '安吉白茶': '安吉白茶',
    '六安瓜片': '六安瓜片', '瓜片': '六安瓜片',
    '白毫银针': '白毫银针', '银针': '白毫银针', '白牡丹': '白牡丹', '寿眉': '寿眉', '贡眉': '寿眉',
    '君山银针': '君山银针', '蒙顶黄芽': '蒙顶黄芽', '霍山黄芽': '蒙顶黄芽',
    '铁观音': '铁观音', '观音': '铁观音',
    '大红袍': '大红袍', '肉桂': '武夷肉桂', '武夷肉桂': '武夷肉桂', '水仙': '大红袍',
    '凤凰单丛': '凤凰单丛', '单丛': '凤凰单丛', '鸭屎香': '凤凰单丛', '蜜兰香': '凤凰单丛',
    '冻顶乌龙': '冻顶乌龙', '台湾乌龙': '冻顶乌龙',
    '正山小种': '正山小种', '小种': '正山小种', '祁门红茶': '祁门红茶', '祁红': '祁门红茶',
    '金骏眉': '金骏眉', '滇红': '滇红', '英红九号': '滇红',
    '普洱熟茶': '普洱熟茶', '熟普': '普洱熟茶', '熟普洱': '普洱熟茶', '普洱': '普洱熟茶',
    '普洱生茶': '普洱生茶', '生普': '普洱生茶', '生普洱': '普洱生茶',
    '六堡茶': '六堡茶', '六堡': '六堡茶', '安化黑茶': '安化黑茶', '黑茶': '安化黑茶', '茯砖': '安化黑茶', '千两茶': '安化黑茶'
  };

  const CATEGORY_ALIAS = {
    '绿茶': 'green', '不发酵': 'green',
    '白茶': 'white', '微发酵': 'white',
    '黄茶': 'yellow', '轻发酵': 'yellow', '闷黄': 'yellow',
    '青茶': 'oolong', '乌龙': 'oolong', '乌龙茶': 'oolong', '半发酵': 'oolong',
    '红茶': 'black', '全发酵': 'black',
    '黑茶': 'dark', '后发酵': 'dark', '普洱类': 'dark'
  };

  // 按长度排序，优先匹配长词
  const aliasKeys = Object.keys(TEA_ALIAS).sort((a, b) => b.length - a.length);
  const catKeys = Object.keys(CATEGORY_ALIAS).sort((a, b) => b.length - a.length);

  function findTeas(text) {
    const t = norm(text);
    const hits = [];
    for (const k of aliasKeys) {
      if (t.includes(k)) {
        const name = TEA_ALIAS[k];
        if (!hits.includes(name)) hits.push(name);
      }
    }
    // 避免「安化黑茶」同时命中黑茶类、「普洱生茶」命中熟普等误判
    return hits;
  }

  function findCategory(text) {
    const t = norm(text);
    for (const k of catKeys) {
      if (t.includes(k)) return D.categories.find(c => c.id === CATEGORY_ALIAS[k]);
    }
    return null;
  }

  function getTea(name) { return D.teas.find(t => t.name === name); }
  function getCategoryOfTea(name) {
    const tea = getTea(name);
    if (!tea) return null;
    return D.categories.find(c => tea.category.includes(c.name)) || D.categories.find(c => c.name === tea.category);
  }

  function makeTeaCard(name) {
    const tea = getTea(name);
    if (!tea) return null;
    return {
      type: 'tea', title: tea.name, subtitle: tea.category + ' · ' + tea.origin,
      soup: tea.soup, aroma: tea.aroma, taste: tea.taste,
      desc: tea.desc, story: tea.story || '', tags: tea.tags,
      action: { label: '看冲泡参数', kind: 'brew', tea: tea.name }
    };
  }

  function makeBrewCard(name, opts) {
    const tea = getTea(name);
    const cat = tea ? getCategoryOfTea(name) : null;
    const src = tea || cat;
    if (!src) return null;
    const seconds = parseSeconds(tea ? tea.steep : cat.steep);
    return {
      type: 'brew', title: (tea ? tea.name : cat.name) + ' · 冲泡小笺',
      temp: tea ? tea.temp : cat.temp,
      ratio: tea ? tea.ratio : cat.ratio,
      vessel: tea ? tea.vessel : cat.vessel,
      steep: tea ? tea.steep : cat.steep,
      times: tea ? tea.times : cat.times,
      seconds: opts && opts.seconds ? opts.seconds : seconds,
      tip: (cat && cat.tip) || '出汤后趁热闻香，稍晾再入口，回甘更清晰。'
    };
  }

  function parseSeconds(str) {
    const m = String(str || '').match(/(\d+)\s*(分钟|分|秒|s|min)/);
    if (!m) return 60;
    const n = parseInt(m[1], 10);
    return m[2].includes('分') ? n * 60 : n;
  }

  function makeCompareCard(nameA, nameB) {
    const a = getTea(nameA) || D.categories.find(c => c.name === nameA || c.name.includes(nameA));
    const b = getTea(nameB) || D.categories.find(c => c.name === nameB || c.name.includes(nameB));
    if (!a || !b) return null;
    const isTeaA = !!getTea(nameA), isTeaB = !!getTea(nameB);
    return {
      type: 'compare',
      title: (isTeaA ? a.name : a.name) + '  VS  ' + (isTeaB ? b.name : b.name),
      left: { name: a.name, sub: a.category || a.ferment, color: a.color || '#8FB573' },
      right: { name: b.name, sub: b.category || b.ferment, color: b.color || '#B86B4B' },
      rows: [
        ['工艺 / 发酵', a.ferment || a.category, b.ferment || b.category],
        ['汤色', a.soup, b.soup],
        ['香气', a.aroma, b.aroma],
        ['滋味', a.taste, b.taste],
        ['水温', a.temp, b.temp],
        ['耐泡度', a.times, b.times]
      ]
    };
  }

  function detectIntent(raw, ctx) {
    const t = norm(raw);
    const scores = {};

    const rules = {
      greeting: ['你好', '您好', '哈喽', '嗨', '在吗', '在不在', '早上好', '上午好', '中午好', '下午好', '晚上好', 'hi', 'hello', '茶小灵'],
      identity: ['你是谁', '叫什么', '介绍下你', '介绍一下你', '你是什么', '吉祥物', '能做什么', '会什么', '有什么本事', '你的设定', '人设'],
      thanks: ['谢谢', '多谢', '感谢', '辛苦了', '谢啦'],
      bye: ['再见', '拜拜', '晚安', '下次聊', '先走了', '回见'],
      praise: ['好厉害', '真棒', '厉害呀', '喜欢你', '好可爱', '可爱', '赞', '聪明', '懂好多', '学到了'],
      emotion: ['好累', '很累', '累了', '烦', '难过', '不开心', '压力大', '焦虑', '无聊', '放松', '静一静', '心情不好', 'emo'],
      overview: ['六大茶类', '六大类', '茶类', '怎么分类', '怎么分', '分类', '有哪些茶', '入门', '茶叶种类', '几种茶', '基础'],
      compare: ['区别', '不同', '对比', '一样吗', '一样么', '哪个更好', '比一比', '比较', 'vs', '差别', '分不清'],
      brew: ['怎么泡', '如何泡', '泡法', '冲泡', '水温', '多少度', '几度', '泡多久', '几分钟', '投茶', '几克', '茶水比', '出汤', '闷泡', '冷泡', '煮茶', '怎么煮', '用什么泡', '怎么冲', '泡茶'],
      recommend: ['推荐', '适合', '选什么', '喝什么', '买什么', '挑', '建议', '不知道喝', '帮我选', '来一款', '有什么好喝', '第一款', '想喝', '喝点', '来杯', '来点', '什么茶'],
      etiquette: ['礼仪', '礼节', '礼数', '敬茶', '叩指', '待客', '茶席', '规矩', '怎么喝才', '茶道', '品茶', '分茶', '奉茶'],
      history: ['历史', '由来', '典故', '传说', '故事', '陆羽', '茶经', '茶马古道', '神农', '起源', '唐代', '宋代', '明清', '点茶', '煎茶', '贡茶', '茶字'],
      poem: ['诗', '诗词', '茶诗', '诗句', '吟', '名句', '卢仝', '苏轼', '皎然', '七碗'],
      health: ['功效', '健康', '减肥', '空腹', '失眠', '咖啡因', '胃', '暖胃', '养胃', '上火', '怀孕', '孕妇', '儿童', '隔夜', '醉茶', '身体', '提神', '好处', '副作用'],
      storage: ['保存', '储存', '存放', '保质期', '过期', '怎么存', '受潮', '陈放', '罐', '冰箱'],
      season: ['季节', '春天', '夏天', '秋天', '冬天', '春季', '夏季', '秋季', '冬季', '节气', '天冷', '天热', '入冬', '开春'],
      vessel: ['茶具', '紫砂', '盖碗', '玻璃杯', '茶壶', '器具', '用什么杯', '三才碗', '煮茶壶'],
      steps: ['步骤', '流程', '怎么开始', '完整', '六步', '一二三'],
      more: ['再讲', '再来', '还有呢', '继续', '更多', '另外']
    };

    for (const [intent, words] of Object.entries(rules)) {
      if (has(t, words)) scores[intent] = (scores[intent] || 0) + 2;
    }
    // 特殊上下文省略
    if (ctx.lastTea && has(t, ['它', '这茶', '这款', '这个茶', '这壶', '它怎么'])) scores.brew += 1;
    if (has(t, ['茶']) && has(t, ['怎么', '如何', '什么'])) {
      if (!Object.keys(scores).length) scores.tea = 1;
    }
    scores.tea = (scores.tea || 0) + 1;

    // 推荐请求优先于健康科普（如「想喝点暖胃的茶」）
    if (scores.recommend && has(t, ['想喝', '喝点', '来杯', '来点', '推荐', '选', '适合']) && scores.recommend >= (scores.health || 0)) {
      return 'recommend';
    }

    const sorted = Object.entries(scores).sort((a, b) => b[1] - a[1]);
    return sorted.length ? sorted[0][0] : 'fallback';
  }

  function reply(raw, ctx) {
    ctx = ctx || { lastTea: null, lastCategory: null, lastIntent: null, turn: 0 };
    const text = String(raw || '').trim();
    const t = norm(text);
    const intent = detectIntent(text, ctx);
    let teas = findTeas(text);
    let category = findCategory(text);

    // 省略实体时沿用上下文
    if (!teas.length && !category && ctx.lastTea && has(t, ['它', '这茶', '这款', '这个', '刚才', '上面', '怎么泡', '水温', '适合'])) {
      if (ctx.lastTea) teas = [ctx.lastTea];
      else if (ctx.lastCategory) category = D.categories.find(c => c.id === ctx.lastCategory);
    }

    const res = {
      text: '', mood: 'happy', cards: [], suggestions: [],
      lastTea: teas[0] || ctx.lastTea,
      lastCategory: category ? category.id : ctx.lastCategory,
      lastIntent: intent
    };

    // ---------- 问候 / 闲聊 ----------
    if (intent === 'greeting') {
      const hour = new Date().getHours();
      const greet = hour < 11 ? '早安' : hour < 14 ? '午安' : hour < 18 ? '下午好' : '晚上好';
      res.text = `${greet}呀～我是茶小灵，头顶两片茶芽、怀里捧着盖碗的那个小家伙！${pick(['今日想聊点什么茶事？', '要不要先挑一盏合心意的茶？', '这一盏，咱们从哪儿聊起？'])}`;
      res.mood = 'happy';
      res.cards = [{ type: 'welcome', title: '茶小灵 · 茶事小友', motto: D.mascot.motto, traits: D.mascot.traits }];
      res.suggestions = ['六大茶类怎么分？', '给我推荐一款茶', '客来敬茶有什么讲究？'];
      return res;
    }
    if (intent === 'identity') {
      res.text = `我是${D.mascot.name}，${D.mascot.title}。${D.mascot.bio}我偏爱把复杂的茶事讲得慢慢的、暖暖的，你尽管问～`;
      res.mood = 'proud';
      res.cards = [{ type: 'welcome', title: '关于茶小灵', motto: D.mascot.motto, traits: D.mascot.traits, bio: D.mascot.bio }];
      res.suggestions = ['六大茶类怎么分？', '来一首茶诗吧', '泡茶有什么讲究？'];
      return res;
    }
    if (intent === 'thanks') {
      res.text = pick(['不客气呀～茶汤正好，慢慢喝。', '能陪你聊茶，是小灵的欢喜。', '举手之劳！下回再来续一盏～']);
      res.mood = 'happy';
      res.suggestions = ['再给我讲个茶典故吧', '泡茶有什么讲究？', '给我推荐一款茶'];
      return res;
    }
    if (intent === 'bye') {
      res.text = pick(['这就走啦？小灵先把这盏茶替你温着，下次来还热的～', '慢走呀，愿今日有一盏茶合你心意。', '再会～记得少喝浓茶、多留点清闲给自己。']);
      res.mood = 'cozy';
      res.suggestions = ['再来聊聊天', '给我推荐一款茶'];
      return res;
    }
    if (intent === 'praise') {
      res.text = pick(['嘿嘿，被你夸得茶芽都翘起来啦～', '多谢喜欢！小灵最喜欢认真听茶的人了。', '开心！那我再把这盏茶泡得更仔细些～']);
      res.mood = 'happy';
      res.suggestions = ['来一首茶诗吧', '给我推荐一款茶', '六大茶类怎么分？'];
      return res;
    }
    if (intent === 'emotion') {
      res.text = '先别急着赶路呀，坐下来，小灵替你斟一盏温热的茶。' + pick([
        '茶汤不烫不凉的时候，心也常常会慢下来一点。',
        '把烦恼暂时搁在茶席外，咱们只管听水沸、看叶舒。',
        '一盏茶的时间不长，却刚好够好好喘口气。'
      ]);
      res.mood = 'cozy';
      res.cards = [{ type: 'quote', text: '「三碗搜枯肠，惟有文字五千卷；四碗发轻汗，平生不平事，尽向毛孔散。」—— 唐 · 卢仝' }];
      res.suggestions = ['泡点什么能让人放松？', '给我推荐一款茶', '来一首茶诗吧'];
      return res;
    }

    // ---------- 对比 ----------
    if (intent === 'compare' || (teas.length >= 2 && has(t, ['和', '与', '跟', '还是', '比']))) {
      let a, b;
      if (teas.length >= 2) { a = teas[0]; b = teas[1]; }
      else if (teas.length === 1 && category) { a = teas[0]; b = category.name; }
      else if (category && has(t, ['和', '与', '跟', '比'])) {
        const other = D.categories.find(c => c.id !== category.id && (t.includes(c.name) || t.includes(c.name.replace('（乌龙茶）', ''))));
        a = category.name; b = other ? other.name : D.categories.find(c => c.id !== category.id).name;
      } else if (ctx.lastTea && teas.length === 1) { a = teas[0]; b = ctx.lastTea; }
      else if (has(t, ['绿茶', '红茶'])) { a = '绿茶'; b = '红茶'; }
      else if (has(t, ['生普', '熟普'])) { a = '普洱生茶'; b = '普洱熟茶'; }
      else if (has(t, ['乌龙', '绿茶'])) { a = '青茶（乌龙茶）'; b = '绿茶'; }
      else if (has(t, ['白茶', '绿茶'])) { a = '白茶'; b = '绿茶'; }
      else if (has(t, ['岩茶', '铁观音'])) { a = '大红袍'; b = '铁观音'; }

      const card = a && b && a !== b ? makeCompareCard(a, b) : null;
      if (card) {
        res.text = `好问题！${a}与${b}最根本的差别，在于「发酵程度」与制作工艺——这一点又牵出汤色、香气和口感的不同。小灵给你列成小笺啦：`;
        res.mood = 'proud';
        res.cards = [card];
        res.suggestions = [`${a}怎么泡？`, `${b}怎么泡？`, '六大茶类怎么分？'];
        return res;
      }
    }

    // ---------- 推荐 ----------
    if (intent === 'recommend') {
      const scene = [];
      let picks = [];
      if (has(t, ['暖胃', '养胃', '胃', '冬天', '天冷', '冷', '围炉', '手脚冰凉'])) {
        scene.push('温润暖身');
        picks = ['普洱熟茶', '正山小种', '寿眉'];
      } else if (has(t, ['夏天', '天热', '解暑', '清爽', '清火', '冷泡'])) {
        scene.push('清冽解暑');
        picks = ['西湖龙井', '白牡丹', '安吉白茶'];
      } else if (has(t, ['秋天', '秋燥', '干燥', '润燥'])) {
        scene.push('平和润燥');
        picks = ['铁观音', '凤凰单丛', '蒙顶黄芽'];
      } else if (has(t, ['春天', '春', '醒春'])) {
        scene.push('鲜爽醒春');
        picks = ['碧螺春', '西湖龙井', '黄山毛峰'];
      } else if (has(t, ['不苦', '甜', '清甜', '柔和', '新手', '入门', '不太懂', '怕苦'])) {
        scene.push('甜柔好入口');
        picks = ['白牡丹', '滇红', '金骏眉'];
      } else if (has(t, ['花香', '香', '香气'])) {
        scene.push('香高怡人');
        picks = ['凤凰单丛', '铁观音', '碧螺春'];
      } else if (has(t, ['提神', '工作', '办公', '熬夜', '看书'])) {
        scene.push('清扬提神');
        picks = ['西湖龙井', '信阳毛尖', '铁观音'];
      } else if (has(t, ['放松', '睡前', '安静', '慢', '养生'])) {
        scene.push('温和慢饮');
        picks = ['老白茶', '寿眉', '普洱熟茶'];
        picks = picks.filter(p => getTea(p)).concat(['寿眉', '普洱熟茶']).slice(0, 3);
      } else if (has(t, ['送礼', '送人', '长辈', '客人', '待客'])) {
        scene.push('体面待客');
        picks = ['西湖龙井', '大红袍', '祁门红茶'];
      } else if (has(t, ['浓', '醇厚', '重口', '岩韵', '霸气'])) {
        scene.push('醇厚有劲');
        picks = ['大红袍', '武夷肉桂', '普洱熟茶'];
      } else {
        scene.push('今日适饮');
        const bySeason = { 春: ['西湖龙井', '碧螺春'], 夏: ['白牡丹', '安吉白茶'], 秋: ['铁观音', '蒙顶黄芽'], 冬: ['普洱熟茶', '正山小种'] }[seasonNow()];
        picks = [...bySeason, '寿眉'];
      }
      picks = uniq(picks).filter(p => getTea(p)).slice(0, 3);
      res.text = `小灵按「${scene[0]}」替你挑了几款，都是温和不踩雷的选择：${picks[0]}最贴合，另外两款也各有性格～点开卡片还能直接看冲泡参数。`;
      res.mood = 'happy';
      res.cards = picks.map(p => makeTeaCard(p)).filter(Boolean);
      res.suggestions = [`${picks[0]}怎么泡？`, '六大茶类怎么分？', '饮茶有什么小讲究？'];
      return res;
    }

    // ---------- 六大茶类总览 ----------
    if (intent === 'overview' && !teas.length && !category) {
      res.text = '茶按「发酵程度」与工艺，通常分为六大类：绿、白、黄、青（乌龙）、红、黑。发酵越轻越清鲜，越重越醇厚——小灵把每一类的性子都写成小卡啦：';
      res.mood = 'proud';
      res.cards = [{
        type: 'categories', title: '六大茶类一览',
        items: D.categories.map(c => ({ id: c.id, name: c.name, en: c.en, ferment: c.ferment, color: c.color, soup: c.soup, taste: c.taste, examples: c.examples.slice(0, 3) }))
      }];
      res.suggestions = ['绿茶和红茶有什么区别？', '我是新手，该从哪类茶开始？', '白茶为什么叫白茶？'];
      return res;
    }

    // ---------- 冲泡 ----------
    if (intent === 'brew' || (intent === 'steps' && !teas.length && !category)) {
      const targetName = teas[0] || (category ? category.name : null) || ctx.lastTea;
      const brewCard = makeBrewCard(targetName);
      if (brewCard) {
        res.text = `冲一壶${targetName}，小灵给你记好了水温与投茶的分寸。${has(t, ['几度', '水温']) ? '水温是关键，' : ''}记住「嫩芽低温、老叶沸水」，基本就稳啦～`;
        res.mood = 'proud';
        res.cards = [brewCard];
        if (intent === 'steps' || has(t, ['步骤', '流程', '怎么泡'])) {
          res.cards.push({ type: 'steps', title: '一盏茶 · 冲泡六步', items: D.brewingSteps });
        }
        res.suggestions = ['泡茶有什么器具讲究？', '这茶适合什么季节喝？', '开始泡茶计时'];
        return res;
      }
      // 通用泡茶流程
      res.text = '不同茶性子不同，但泡好一盏茶，有共通的六步功课。选好茶之后，小灵还可以给你专属的水温与时间～';
      res.mood = 'proud';
      res.cards = [{ type: 'steps', title: '一盏茶 · 冲泡六步', items: D.brewingSteps }];
      res.suggestions = ['龙井怎么泡？', '铁观音怎么泡？', '普洱熟茶怎么泡？'];
      return res;
    }

    // ---------- 礼仪 ----------
    if (intent === 'etiquette') {
      res.text = '中式茶礼不重在繁复，而重在「让客人舒服」。茶倒七分、先长后幼、叩指致谢，这几条记牢就很得体了：';
      res.mood = 'cozy';
      res.cards = [{ type: 'list', title: '茶席礼仪小笺', items: D.etiquette.map(e => ({ title: e.title, text: e.text })) }];
      res.suggestions = ['茶七饭八酒十分是什么意思？', '给我讲讲叩指礼的来历', '来一首待客的茶诗'];
      return res;
    }

    // ---------- 历史典故 ----------
    if (intent === 'history') {
      let list = D.stories;
      if (has(t, ['陆羽', '茶经'])) list = D.stories.filter(s => s.title.includes('陆羽'));
      else if (has(t, ['茶马'])) list = D.stories.filter(s => s.title.includes('茶马'));
      else if (has(t, ['神农'])) list = D.stories.filter(s => s.title.includes('神农'));
      else if (has(t, ['叩指', '敬茶'])) list = D.stories.filter(s => s.title.includes('叩指'));
      else if (has(t, ['茶字', '由来'])) list = D.stories.filter(s => s.title.includes('「茶」字'));
      else if (has(t, ['唐宋', '煎茶', '点茶'])) list = D.stories.filter(s => s.title.includes('唐煎'));
      else if (has(t, ['故事', '典故', '传说', '历史'])) list = pick([D.stories, D.stories.filter(s => s.title.includes('陆羽')), D.stories.filter(s => s.title.includes('茶马'))]);
      res.text = '茶的历史，其实是一部中国人慢慢把草木喝成文化的时间书。这一段小灵慢慢讲给你听：';
      res.mood = 'proud';
      res.cards = [{ type: 'list', title: '茶事典故', items: list.map(s => ({ title: s.title, text: s.text, sub: s.era })) }];
      res.suggestions = ['再讲个茶典故', '来一首茶诗吧', '陆羽是谁？'];
      return res;
    }

    // ---------- 茶诗 ----------
    if (intent === 'poem') {
      let poem;
      if (has(t, ['卢仝', '七碗'])) poem = D.poems[0];
      else if (has(t, ['寒夜', '客来', '梅花'])) poem = D.poems[1];
      else if (has(t, ['苏轼', '东坡', '汲江'])) poem = D.poems[2];
      else if (has(t, ['皎然', '三饮', '茶道'])) poem = D.poems[3];
      else poem = pick(D.poems);
      res.text = '好呀，小灵替你斟一首茶诗，配着茶汤读最有味道～';
      res.mood = 'cozy';
      res.cards = [{ type: 'poem', title: poem.title, author: poem.author, lines: poem.lines, note: poem.note }];
      res.suggestions = ['再来一首茶诗', '讲讲陆羽和《茶经》', '冬夜适合喝什么茶？'];
      return res;
    }

    // ---------- 健康 ----------
    if (intent === 'health') {
      let list = D.health;
      if (has(t, ['空腹', '醉茶'])) list = D.health.filter(h => h.title.includes('空腹'));
      else if (has(t, ['失眠', '睡前', '咖啡因'])) list = D.health.filter(h => h.title.includes('睡前'));
      else if (has(t, ['服药', '药'])) list = D.health.filter(h => h.title.includes('服药'));
      else if (has(t, ['隔夜'])) list = D.health.filter(h => h.title.includes('隔夜'));
      else if (has(t, ['多少', '过量', '适量'])) list = D.health.filter(h => h.title.includes('适量'));
      res.text = '喝茶讲究「适口为珍」，也要照顾自己的身体节奏。小灵把要紧的几条记在这里（不是医疗建议，特殊体质请遵医嘱）：';
      res.mood = 'cozy';
      res.cards = [{ type: 'list', title: '饮茶小贴士', items: list.map(h => ({ title: h.title, text: h.text })) }];
      res.suggestions = ['暖胃适合喝什么茶？', '睡前喝什么茶比较好？', '给我推荐一款茶'];
      return res;
    }

    // ---------- 储存 ----------
    if (intent === 'storage') {
      const target = teas[0] || ctx.lastTea;
      const isGreen = target && ['西湖龙井', '碧螺春', '黄山毛峰', '信阳毛尖', '安吉白茶', '六安瓜片'].includes(target);
      const isAged = target && ['普洱熟茶', '普洱生茶', '寿眉', '白毫银针', '白牡丹', '六堡茶', '安化黑茶'].includes(target);
      let text = '存茶四字诀：避光、密封、防潮、防异味。';
      if (isGreen) text += `像${target}这样的绿茶最怕氧化与高温，建议铝箔袋密封后冷藏（0–5℃），取出后回温再开封，一年内趁鲜喝完最好。`;
      else if (isAged) text += `${target}属于可陈放的一类，用紫砂罐或纸箱置于阴凉通风、无异味处，不必进冰箱；每年翻看一次，留意受潮。`;
      else text += '日常可用锡罐、瓷罐或铝箔袋密封，放在阴凉干燥处，远离厨房与香皂；白茶、乌龙、红茶都能存出不同风味，绿茶则宜趁鲜。';
      res.text = text;
      res.mood = 'proud';
      res.cards = [{ type: 'list', title: '存茶备忘', items: [
        { title: '绿茶 · 趁鲜冷藏', text: '密封后冷藏，取出先回温再开袋，防冷凝水。' },
        { title: '白茶 · 阴凉陈放', text: '纸箱或陶罐离地存放，避光防潮，越陈越醇。' },
        { title: '乌龙 / 红茶 · 密封避光', text: '小份分装，减少频繁开合，避免吸味串香。' },
        { title: '普洱 / 黑茶 · 通风转化', text: '不要真空、不进冰箱，控湿防霉，让微生物慢慢工作。' }
      ] }];
      res.suggestions = ['寿眉怎么泡？', '普洱熟茶怎么泡？', '绿茶和红茶有什么区别？'];
      return res;
    }

    // ---------- 茶具 ----------
    if (intent === 'vessel' && !teas.length) {
      res.text = '器物是茶汤的另一半性格：嫩芽怕闷，交给透明玻璃杯；想不夺香，白瓷盖碗最稳；陈茶要聚味，紫砂壶最懂它。';
      res.mood = 'proud';
      res.cards = [{ type: 'list', title: '选器小笺', items: D.vessels.map(v => ({ title: v.name + ' · ' + v.fit, text: v.text })) }];
      res.suggestions = ['龙井用什么杯泡？', '普洱熟茶怎么泡？', '泡茶有什么步骤？'];
      return res;
    }

    // ---------- 节气 ----------
    if (intent === 'season' || (has(t, ['喝什么']) && D.seasonsKey.some(k => t.includes(k)))) {
      const s = seasonNow();
      const cur = D.seasons.find(x => x.key === s);
      res.text = `如今正值${s}季，${cur.title.split(' · ')[1]}最合时令。${cur.text}小灵把四季饮茶都抄在下面啦：`;
      res.mood = 'cozy';
      res.cards = [{ type: 'list', title: '四时饮茶笺', items: D.seasons.map(x => ({ title: x.title, text: x.text, highlight: x.key === s })) }];
      res.suggestions = [s === '冬' ? '推荐几款暖胃的茶' : '给我推荐一款茶', '白茶为什么适合存放？', '来一首茶诗吧'];
      return res;
    }

    // ---------- 具体茶 / 茶类 ----------
    if (teas.length || category) {
      if (teas.length) {
        const name = teas[0];
        const tea = getTea(name);
        const cat = getCategoryOfTea(name);
        const brewIntent = has(t, ['泡', '水温', '度', '克', '比例', '器具', '多久', '时间']);
        res.text = brewIntent
          ? `呀，${name}正适合好好泡一壶！${tea ? tea.desc : ''}小灵把水温与出汤的分寸写在小笺上了～`
          : `${name}，${cat ? cat.name : ''}里的${tea ? '' : ''}一味好茶。${tea ? tea.desc : ''}${tea && tea.story ? ' 还有段小故事：' + tea.story : ''}`;
        res.mood = 'happy';
        res.cards = [makeTeaCard(name)];
        if (brewIntent || has(t, ['怎么喝', '冲泡'])) res.cards.push(makeBrewCard(name));
        else res.cards.push(makeBrewCard(name));
        res.suggestions = [`${name}适合什么季节？`, `${name}怎么存？`, `和${otherTea(name)}有什么区别？`];
        return res;
      }
      if (category) {
        res.text = `${category.name}（${category.ferment}）——${category.desc}`;
        res.mood = 'proud';
        res.cards = [{
          type: 'category-detail', title: category.name, subtitle: category.en + ' · ' + category.ferment,
          color: category.color, soup: category.soup, aroma: category.aroma, taste: category.taste,
          nature: category.nature, key: category.key, desc: category.desc, tip: category.tip,
          examples: category.examples, brew: makeBrewCard(category.name)
        }];
        res.suggestions = [`${category.examples[0]}怎么泡？`, '六大茶类怎么分？', '给我推荐一款茶'];
        return res;
      }
    }

    // ---------- 追问上下文 / 继续 ----------
    if (intent === 'more' && ctx.lastTea) {
      const tea = getTea(ctx.lastTea);
      res.text = `关于${ctx.lastTea}，再补一段小灵的私藏笔记：${tea ? (tea.story || tea.tip || tea.desc) : '这茶汤色清亮，值得慢慢体会。'}`;
      res.mood = 'happy';
      res.cards = [makeBrewCard(ctx.lastTea)];
      res.suggestions = ['给我推荐一款茶', '来一首茶诗吧', '茶席有什么礼仪？'];
      return res;
    }

    // ---------- 优雅兜底 ----------
    const gentle = [
      '嗯……这一问倒把小灵问得轻轻歪了下茶芽。不过茶事无小事，换个角度说说，你想聊的是「怎么泡」「怎么选」，还是它背后的故事？',
      '这话题比一盏陈普还深呢～小灵目前最拿手的是六大茶类、名茶品鉴、冲泡分寸、茶礼典故与选茶推荐，我们从中挑一个慢慢聊？',
      '先把茶盏放下，慢慢说～如果你是想问某款茶的味道、泡法或来历，报个茶名，小灵立刻给你翻小笺。'
    ];
    res.text = pick(gentle);
    res.mood = 'curious';
    res.suggestions = ['六大茶类怎么分？', '龙井怎么泡最好喝？', '给我推荐一款茶', '来一首茶诗吧'];
    return res;
  }

  function otherTea(name) {
    const tea = getTea(name);
    const cat = getCategoryOfTea(name);
    const same = D.teas.filter(t => t.name !== name && (!cat || t.category === cat.category));
    return same.length ? pick(same).name : '西湖龙井';
  }

  function seasonNow() {
    const m = new Date().getMonth() + 1;
    if (m >= 3 && m <= 5) return '春';
    if (m >= 6 && m <= 8) return '夏';
    if (m >= 9 && m <= 11) return '秋';
    return '冬';
  }

  window.TEA_ENGINE = { reply, findTeas, findCategory };
})();
