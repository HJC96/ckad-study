// CKAD 오답노트: 코드 복사, 정답 가리기, 목차 위치 표시, 복습 체크 저장
(() => {
  'use strict';

  const store = {
    get(key) {
      try { return localStorage.getItem(key); } catch { return null; }
    },
    set(key, value) {
      try { localStorage.setItem(key, value); } catch { /* 저장이 막힌 환경이면 무시 */ }
    },
  };

  // 코드 블록 복사 버튼
  document.querySelectorAll('.code').forEach((box) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'copy';
    button.textContent = '복사';
    button.addEventListener('click', async () => {
      const text = box.querySelector('code').innerText;
      try {
        await navigator.clipboard.writeText(text);
      } catch {
        const area = document.createElement('textarea');
        area.value = text;
        document.body.appendChild(area);
        area.select();
        document.execCommand('copy');
        area.remove();
      }
      button.textContent = '복사됨';
      setTimeout(() => { button.textContent = '복사'; }, 1200);
    });
    box.appendChild(button);
  });

  // 정답 가리기: 오답 카드의 정답·이유를 흐리게, 누르면 하나씩 보임
  const quizButton = document.querySelector('.quiz-toggle');
  if (quizButton) {
    const apply = (on) => {
      document.body.classList.toggle('quiz', on);
      quizButton.setAttribute('aria-pressed', String(on));
      quizButton.textContent = on ? '정답 보이기' : '정답 가리기';
    };
    let on = store.get('ckad-quiz') === '1';
    apply(on);
    quizButton.addEventListener('click', () => {
      on = !on;
      store.set('ckad-quiz', on ? '1' : '0');
      document.querySelectorAll('.revealed').forEach((el) => el.classList.remove('revealed'));
      apply(on);
    });
    document.addEventListener('click', (event) => {
      if (!document.body.classList.contains('quiz')) return;
      const item = event.target.closest('.lab li.answer, .lab li.why');
      if (item && !item.classList.contains('revealed')) {
        item.classList.add('revealed');
        event.preventDefault();
      }
    });
  }

  // 목차: 좁은 화면에서는 접어 두고, 지금 읽는 위치를 표시
  const toc = document.querySelector('.toc details');
  if (toc) {
    const narrow = window.matchMedia('(max-width: 1099px)');
    toc.open = !narrow.matches;
    narrow.addEventListener('change', (event) => { toc.open = !event.matches; });
  }

  const links = [...document.querySelectorAll('.toc a[href^="#"]')];
  const targets = links
    .map((a) => [a, document.getElementById(decodeURIComponent(a.getAttribute('href').slice(1)))])
    .filter(([, el]) => el);
  if (targets.length) {
    let ticking = false;
    const update = () => {
      ticking = false;
      let current = null;
      for (const [a, el] of targets) {
        if (el.getBoundingClientRect().top <= 110) current = a;
        else break;
      }
      links.forEach((a) => a.classList.toggle('active', a === current));
    };
    window.addEventListener('scroll', () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(update);
      }
    }, { passive: true });
    update();
  }

  // 목차 페이지: 복습 체크 상태 저장
  document.querySelectorAll('input[data-key]').forEach((box) => {
    const key = 'ckad-todo-' + box.dataset.key;
    box.checked = store.get(key) === '1';
    box.addEventListener('change', () => store.set(key, box.checked ? '1' : '0'));
  });
})();
