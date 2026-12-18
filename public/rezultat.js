(() => {
  const secure = location.protocol === 'https:' || location.hostname === 'localhost';
  const available = secure ? fetch('/.netlify/functions/results')
    .then(response => response.ok && response.json())
    .then(payload => Boolean(payload.ok))
    .catch(() => false) : Promise.resolve(false);
  let attemptId = null;
  let sent = false;
  let sending = false;
  const make = (tag, text) => {
    const node = document.createElement(tag);
    node.textContent = text;
    return node;
  };
  window.startSavedAttempt = () => {
    attemptId = secure && crypto.randomUUID ? crypto.randomUUID() : null;
    sent = false;
    sending = false;
  };
  window.showSavedResult = async (container, material, score, total) => {
    const currentAttempt = attemptId;
    if (!currentAttempt || !await available || currentAttempt !== attemptId || !container.isConnected) return;
    container.querySelector('.save-result')?.remove();
    const form = make('form', '');
    form.className = 'save-result';
    const status = make('p', sent ? 'Результат отправлен.' : '');
    status.setAttribute('role', 'status');
    if (!sent) {
      const hint = make('p', 'Впиши фамилию, имя и класс, чтобы Светлана Анатольевна увидела результат.');
      const fields = [
        ['surname', 'Фамилия', 'family-name', 50],
        ['name', 'Имя', 'given-name', 50],
        ['grade', 'Класс', 'off', 8]
      ];
      form.append(hint);
      for (const [field, title, autocomplete, maxLength] of fields) {
        const label = make('label', title);
        const input = make('input', '');
        input.name = field;
        input.required = true;
        input.maxLength = maxLength;
        input.autocomplete = autocomplete;
        if (field === 'grade') input.placeholder = 'Например, 3Б';
        label.append(input);
        form.append(label);
      }
      const button = make('button', 'Отправить результат');
      button.type = 'submit';
      form.append(button);
      form.addEventListener('submit', async event => {
        event.preventDefault();
        if (sending || sent) return;
        const values = new FormData(form);
        const surname = String(values.get('surname')).trim();
        const name = String(values.get('name')).trim();
        const grade = String(values.get('grade')).trim().toUpperCase();
        const person = /^[\p{L}][\p{L} .’'\-]{0,49}$/u;
        if (!person.test(surname) || !person.test(name) || !/^(?:[1-9]|1[01])\s?[А-ЯЁA-Z]?$/.test(grade)) {
          status.textContent = 'Проверь фамилию, имя и класс. Пример класса: 3Б.';
          return;
        }
        const id = attemptId;
        sending = true;
        button.disabled = true;
        status.textContent = 'Отправляем результат…';
        try {
          const response = await fetch('/.netlify/functions/results', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({surname, name, grade, material, score, total, attemptId:id})
          });
          const payload = await response.json();
          if (!response.ok || !payload.ok) throw Error();
          if (id === attemptId) sent = true;
          status.textContent = 'Результат отправлен.';
          button.textContent = 'Отправлено';
        } catch {
          status.textContent = 'Результат пока не отправлен. Попробуй ещё раз.';
          button.disabled = false;
        } finally {
          if (id === attemptId) sending = false;
        }
      });
    }
    form.append(status);
    container.append(form);
  };
})();
