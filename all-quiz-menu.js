(() => {
  'use strict';
  function element(tag, value, className) {
    const node = document.createElement(tag);
    if (value) node.textContent = value;
    if (className) node.className = className;
    return node;
  }

  function createMagic(practice, study) {
    const group = element('fieldset', '', 'quiz-hub-group');
    group.append(element('legend', 'Magic Book'));
    for (const [label, translation, icon, activate] of [
      ['Fai il quiz', 'কুইজ করুন', '/icons/do_quiz.svg', practice],
      ['Studia i quiz', 'কুইজ শিখুন', '/icons/study_quiz.svg', study]
    ]) {
      const button = element('button', '', 'android-home-quiz-choice');
      button.type = 'button';
      const image = element('img');
      image.width = 26;
      image.height = 26;
      image.src = icon;
      image.alt = '';
      const copy = element('span');
      const bn = element('span', translation);
      bn.lang = 'bn';
      copy.append(element('strong', label), bn);
      button.append(image, copy);
      button.addEventListener('click', activate);
      group.append(button);
    }
    return group;
  }

  function create(names, allowStart = () => true) {
    const all = element('fieldset', '', 'quiz-hub-group');
    all.append(element('legend', 'All Quiz'));
    const caption = element('p', 'Accesso extra', 'quiz-hub-caption');
    const mix = element('a', '', 'quiz-hub-mode');
    mix.href = '/quiz-book/quiz';
    mix.addEventListener('click', event => {
      if (!allowStart()) event.preventDefault();
    });
    const mixBn = element('span', 'সব অধ্যায় থেকে কুইজ');
    mixBn.lang = 'bn';
    mix.append(element('strong', 'Mix quiz'), mixBn);
    const chapters = element('details', '', 'quiz-hub-chapters');
    const summary = element('summary', '', 'quiz-hub-mode');
    const selectBn = element('span', 'এক বা একাধিক অধ্যায় বাছুন');
    selectBn.lang = 'bn';
    summary.append(element('strong', 'Scegli i capitoli'), selectBn);
    const options = element('div', '', 'quiz-hub-options');
    const checked = new Set();
    const start = element('button', 'Inizia il quiz', 'quiz-hub-start');
    start.type = 'button';
    start.disabled = true;
    const count = element('span', '', 'quiz-hub-count');
    count.setAttribute('role', 'status');
    function chapterOption(name, index) {
      const number = index + 1;
      const label = element('label');
      const box = element('input');
      box.type = 'checkbox';
      box.value = String(number);
      box.onchange = () => {
        if (box.checked) checked.add(number);
        else checked.delete(number);
        count.textContent = checked.size === 1 ? '1 capitolo' : checked.size + ' capitoli';
        start.disabled = !checked.size;
      };
      label.append(box, element('b', String(number).padStart(2, '0')), element('span', name),
        window.MagicBookChapterArt.coverImage(number, 'quiz-hub-art'));
      return label;
    }
    chapters.addEventListener('toggle', () => {
      if (chapters.open && !options.childElementCount) options.append(...names.map(chapterOption));
    });
    start.onclick = () => {
      if (!checked.size || !allowStart()) return;
      const params = new URLSearchParams({ source: 'all', chapters: [...checked].sort((a,b) => a-b).join(',') });
      location.assign(window.MagicRoutes?.visit('/quiz?' + params) || '/quiz?' + params);
    };
    const footer = element('div', '', 'quiz-hub-footer');
    footer.append(count, start);
    chapters.append(summary, options, footer);
    all.append(caption, mix, chapters);
    return all;
  }

  window.MagicBookAllQuizMenu = { create, createMagic };
})();
