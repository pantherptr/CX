/* Panthers — data layer.
   Today it reads and writes the browser's localStorage, so the admin page works
   before any backend exists. When Supabase is connected, only the five functions
   marked SWAP change: everything else in the app already talks to this file. */

window.Store = (function () {
  var KEY = { posts: 'pz-posts', courses: 'pz-courses', progress: 'pz-progress' };

  function read(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) { return fallback; }
  }
  function write(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; }
    catch (e) { return false; }
  }
  function uid(prefix) {
    return prefix + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }

  /* ── Safe text → HTML ────────────────────────────────────────────────
     Authors write plain text. Everything is escaped first, so stored content
     can never inject markup; only the few marks below become tags. */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function inline(s) {
    return esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  }
  function toHtml(text) {
    var out = [], para = [], items = [];
    function flushPara() { if (para.length) { out.push('<p>' + inline(para.join(' ')) + '</p>'); para = []; } }
    function flushList() { if (items.length) { out.push('<ul>' + items.join('') + '</ul>'); items = []; } }
    String(text == null ? '' : text).split(/\r?\n/).forEach(function (line) {
      var t = line.trim();
      if (!t) { flushPara(); flushList(); return; }
      if (t.indexOf('## ') === 0) { flushPara(); flushList(); out.push('<h2>' + inline(t.slice(3)) + '</h2>'); return; }
      if (t.indexOf('- ') === 0) { flushPara(); items.push('<li>' + inline(t.slice(2)) + '</li>'); return; }
      flushList(); para.push(t);
    });
    flushPara(); flushList();
    return out.join('');
  }

  var CATS = { idee: 'Idee di business', inv: 'Investimenti', opp: 'Opportunità' };

  /* ── Example content, written to show the structure ───────────────── */
  var SEED_POSTS = [
    { id: 'seed-1', cat: 'idee', date: '2026-09-28', sample: true,
      title: 'Riparazioni a domicilio, partendo dal quartiere',
      excerpt: 'Un mestiere che sai già fare, venduto a chi sta a due strade da te. Come ti fai trovare, quanto chiedere e dove finisce il guadagno.',
      body: 'Questo è un esempio: serve a farti vedere lo schema con cui scrivere ogni idea.\n\n## Cosa serve per partire\n- Gli attrezzi che hai già\n- Un numero di telefono dedicato\n- Le prime dieci persone a cui dirlo\n\n## I numeri\nQui vanno i costi di partenza veri, il prezzo che puoi chiedere e quanto ti resta in tasca a fine mese.\n\n## Dove si rompe\nLa parte che gli altri non raccontano: **cosa può andare storto** e come te ne accorgi prima di averci messo i soldi.' },
    { id: 'seed-2', cat: 'inv', date: '2026-09-25', sample: true,
      title: 'Come guardo un investimento prima di metterci un euro',
      excerpt: 'Non è un consiglio su cosa comprare. È la lista di controllo che uso io, e i motivi per cui la maggior parte delle volte dico di no.',
      body: 'Questo è un esempio.\n\n## Le domande che mi faccio\n- Quanto posso perdere senza che cambi la mia vita\n- In quanto tempo rientro dei soldi\n- Chi ci guadagna se io ci perdo\n\n## Il rischio, detto prima\nNessun guadagno è garantito. Qui scrivo sempre **cosa si rischia davvero**, in euro, non in percentuali che non dicono niente.' },
    { id: 'seed-3', cat: 'opp', date: '2026-09-22', sample: true,
      title: 'Lavoro stagionale pagato sopra la media, candidature aperte',
      excerpt: 'Quando trovo un\'occasione con una scadenza, la metto qui con i dettagli e il link. Chi si muove per primo la prende.',
      body: 'Questo è un esempio.\n\n## Di cosa si tratta\nCosa si fa, dove, per quanto tempo e quanto paga.\n\n## Come candidarsi\nIl passaggio preciso da fare, con la **scadenza** in evidenza.\n\n## Perché te la segnalo\nIl motivo per cui la ritengo buona, e chi secondo me dovrebbe lasciar perdere.' },
    { id: 'seed-4', cat: 'idee', date: '2026-09-18', sample: true,
      title: 'Rivendere quello che gli altri buttano',
      excerpt: 'Si parte con pochi euro e tanta pazienza. Dove si cerca, come si capisce il prezzo giusto e quando conviene lasciar stare.',
      body: 'Questo è un esempio.\n\n## Cosa serve per partire\n- Capitale iniziale basso\n- Un posto dove tenere la roba\n- Tempo per cercare\n\n## I numeri\nMargine reale per pezzo, tempo medio di vendita, e cosa resta invenduto.' },
    { id: 'seed-5', cat: 'inv', date: '2026-09-14', sample: true,
      title: 'Il mese in cui ho perso soldi, e cosa ho sbagliato',
      excerpt: 'I risultati li riporto come sono. Questo è andato male: ecco quanto, perché, e cosa farei diversamente.',
      body: 'Questo è un esempio.\n\n## Cosa ho fatto\nLa decisione presa, con la data e la cifra.\n\n## Com\'è finita\nIl risultato vero, senza arrotondamenti.\n\n## L\'errore\nLa parte utile: cosa non avevo considerato.' }
  ];

  var SEED_COURSES = [
    { id: 'seed-c1', sample: true,
      title: 'Partire da zero',
      summary: 'Il primo corso: come scegliere cosa fare, quanto ti serve davvero per iniziare e come evitare gli errori che costano di più.',
      lessons: [
        { id: 'seed-l1', title: 'Scegliere su cosa puntare', minutes: 12, video: '',
          body: 'Lezione di esempio.\n\n## Cosa vedi in questa lezione\n- Come si capisce se un\'idea regge\n- Le tre domande da farsi prima di spendere\n\nIl video arriva qui quando lo registri.' },
        { id: 'seed-l2', title: 'Quanto ti serve per iniziare', minutes: 9, video: '',
          body: 'Lezione di esempio.\n\n## Il conto vero\nCosa devi mettere sul tavolo il primo mese, senza illusioni.' },
        { id: 'seed-l3', title: 'I primi dieci clienti', minutes: 15, video: '',
          body: 'Lezione di esempio.\n\n## Da dove arrivano\nNon dalla pubblicità. Da **chi già ti conosce**.' }
      ] }
  ];

  function seed() {
    if (read(KEY.posts, null) === null) write(KEY.posts, SEED_POSTS);
    if (read(KEY.courses, null) === null) write(KEY.courses, SEED_COURSES);
  }

  function byDate(a, b) { return (b.date || '').localeCompare(a.date || ''); }

  return {
    CATS: CATS,
    toHtml: toHtml,
    esc: esc,
    seed: seed,
    uid: uid,

    /* SWAP → select from "posts" */
    listPosts: function () { return read(KEY.posts, []).slice().sort(byDate); },
    getPost: function (id) {
      return read(KEY.posts, []).filter(function (p) { return p.id === id; })[0] || null;
    },
    /* SWAP → insert/update "posts" */
    savePost: function (post) {
      var all = read(KEY.posts, []);
      if (!post.id) { post.id = uid('p'); all.push(post); }
      else {
        var i = all.findIndex(function (p) { return p.id === post.id; });
        if (i < 0) all.push(post); else all[i] = post;
      }
      return write(KEY.posts, all) ? post : null;
    },
    /* SWAP → delete from "posts" */
    removePost: function (id) {
      write(KEY.posts, read(KEY.posts, []).filter(function (p) { return p.id !== id; }));
    },

    /* SWAP → select from "courses" + "lessons" */
    listCourses: function () { return read(KEY.courses, []); },
    getCourse: function (id) {
      return read(KEY.courses, []).filter(function (c) { return c.id === id; })[0] || null;
    },
    /* SWAP → insert/update "courses" + "lessons" */
    saveCourse: function (course) {
      var all = read(KEY.courses, []);
      if (!course.id) { course.id = uid('c'); all.push(course); }
      else {
        var i = all.findIndex(function (c) { return c.id === course.id; });
        if (i < 0) all.push(course); else all[i] = course;
      }
      return write(KEY.courses, all) ? course : null;
    },
    removeCourse: function (id) {
      write(KEY.courses, read(KEY.courses, []).filter(function (c) { return c.id !== id; }));
    },

    /* Per-member progress. SWAP → "lesson_progress" rows keyed by member id. */
    progress: function () { return read(KEY.progress, {}); },
    isDone: function (lessonId) { return !!read(KEY.progress, {})[lessonId]; },
    setDone: function (lessonId, done) {
      var p = read(KEY.progress, {});
      if (done) p[lessonId] = true; else delete p[lessonId];
      write(KEY.progress, p);
    },
    courseProgress: function (course) {
      var p = read(KEY.progress, {});
      var total = (course.lessons || []).length;
      var done = (course.lessons || []).filter(function (l) { return p[l.id]; }).length;
      return { done: done, total: total, pct: total ? Math.round(done / total * 100) : 0 };
    },

    /* Backup: localStorage is per-browser and can be cleared without warning. */
    exportAll: function () {
      return JSON.stringify({ posts: read(KEY.posts, []), courses: read(KEY.courses, []) }, null, 2);
    },
    importAll: function (json) {
      var data = JSON.parse(json);
      if (!data || typeof data !== 'object') throw new Error('Formato non valido');
      if (Array.isArray(data.posts)) write(KEY.posts, data.posts);
      if (Array.isArray(data.courses)) write(KEY.courses, data.courses);
    },
    resetToSamples: function () {
      write(KEY.posts, SEED_POSTS);
      write(KEY.courses, SEED_COURSES);
      write(KEY.progress, {});
    }
  };
}());
