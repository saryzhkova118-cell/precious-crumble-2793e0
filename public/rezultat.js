(() => {
  const endpoint = '/.netlify/functions/results';
  const person = /^[\p{L}][\p{L} .’'\-]{0,49}$/u;
  const schoolClass = /^(?:[1-9]|1[01])\s?[А-ЯЁA-Z]?$/;
  let pupil;
  let attempt;
  const make = (tag, text = '') => {
    const node = document.createElement(tag);
    node.textContent = text;
    return node;
  };
  const makeStatus = text => {
    const status = make('p', text);
    status.setAttribute('role', 'status');
    return status;
  };

  function showPupilForm() {
    const style = make('style',
      '.pupil-entry{width:min(29rem,calc(100% - 2rem));max-height:calc(100% - 2rem);padding:0;border:1px solid #93aaac;border-radius:1rem;background:#fff;color:#203a3b;overflow:auto}'
      + '.pupil-entry::backdrop{background:#203a3ba8}'
      + '.pupil-entry .save-result{margin:0;padding:clamp(1rem,5vw,1.6rem);border:0;font:1rem/1.45 system-ui,sans-serif}'
      + '.pupil-entry h2{margin:0 0 .45rem;font-size:1.55rem}'
      + '.pupil-entry .save-result label{display:flex;margin:.75rem 0}'
      + '.pupil-entry .save-result input{display:block;width:100%;margin:0;box-sizing:border-box}'
      + '.pupil-entry .save-result button{margin-bottom:0}'
    );
    document.head.append(style);
    const dialog = make('dialog');
    dialog.className = 'pupil-entry';
    dialog.setAttribute('aria-labelledby', 'pupil-entry-title');

    const form = make('form');
    form.className = 'save-result';
    const title = make('h2', 'Перед началом');
    title.id = 'pupil-entry-title';
    form.append(title, make('p', 'Введи фамилию, имя и класс.'));
    for (const [field, labelText, maxLength] of [
      ['surname', 'Фамилия', 50], ['name', 'Имя', 50], ['grade', 'Класс', 8]
    ]) {
      const label = make('label', labelText);
      const input = make('input');
      input.name = field;
      input.required = true;
      input.maxLength = maxLength;
      input.autocomplete = 'off';
      if (field === 'grade') input.placeholder = 'Например, 3Б';
      label.append(input);
      form.append(label);
    }
    const status = makeStatus('');
    const continueButton = make('button', 'Продолжить');
    continueButton.type = 'submit';
    form.append(status, continueButton);

    form.addEventListener('submit', event => {
      event.preventDefault();
      const values = new FormData(form);
      const surname = String(values.get('surname')).trim().normalize('NFC');
      const name = String(values.get('name')).trim().normalize('NFC');
      const grade = String(values.get('grade')).trim().toUpperCase();
      for (const [field, value, pattern, message] of [
        ['surname', surname, person, 'Проверь фамилию. Она должна начинаться с буквы.'],
        ['name', name, person, 'Проверь имя. Оно должно начинаться с буквы.'],
        ['grade', grade, schoolClass, 'Укажи номер класса. Можно добавить букву, например 3Б.']
      ]) {
        if (pattern.test(value)) continue;
        status.textContent = message;
        form.elements.namedItem(field).focus();
        return;
      }
      pupil = {surname, name, grade};
      form.reset();
      dialog.close();
      dialog.remove();
    });
    dialog.addEventListener('cancel', event => event.preventDefault());
    dialog.append(form);
    document.body.prepend(dialog);
    dialog.showModal();
  }

  window.startSavedAttempt = () => {
    attempt = {id: globalThis.crypto?.randomUUID?.(), sent: false, sending: false};
  };

  window.showSavedResult = (container, material, score, total) => {
    const current = attempt;
    if (!pupil || !current?.id) return;
    const existing = container.querySelector('.save-result');
    if (existing?.dataset.attempt === current.id) return;
    existing?.remove();

    const form = make('form');
    form.className = 'save-result';
    form.dataset.attempt = current.id;
    const status = makeStatus(current.sent ? 'Результат отправлен.' : '');
    const button = make('button', current.sent ? 'Отправлено' : 'Отправить результат');
    button.type = 'submit';
    button.disabled = current.sent || current.sending;
    form.append(status, button);
    container.append(form);

    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (current !== attempt || current.sending || current.sent) return;
      current.sending = true;
      button.disabled = true;
      status.textContent = 'Отправляем результат…';
      try {
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({...pupil, material, score, total, attemptId: current.id})
        });
        if (response.status === 503) {
          status.textContent = 'Отправка результатов сейчас недоступна.';
          return;
        }
        if (!response.ok || !(await response.json()).ok) throw new Error('Result not saved');
        current.sent = true;
        status.textContent = 'Результат отправлен.';
        button.textContent = 'Отправлено';
      } catch {
        status.textContent = 'Результат пока не отправлен. Попробуй ещё раз.';
      } finally {
        current.sending = false;
        button.disabled = current.sent;
      }
    });
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', showPupilForm, {once: true});
  } else {
    showPupilForm();
  }
})();
