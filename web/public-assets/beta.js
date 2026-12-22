(function () {
  'use strict';
  const request = async (action, data) => {
    const response = await fetch('/api/beta/' + action, {
      method: 'POST', headers: {'Content-Type': 'application/json'},
      credentials: 'same-origin', body: JSON.stringify(data),
      ...(typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? {signal:AbortSignal.timeout(35000)} : {}),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || result.ok !== true) {
      throw new Error(result.message || 'We could not complete your request. Please try again shortly.');
    }
    return result;
  };
  const message = (node, text, error = false) => {
    node.textContent = text;
    node.dataset.error = String(error);
  };
  const form = document.getElementById('beta-form');
  if (form) {
    const all = document.getElementById('beta-all');
    const apps = Array.from(form.querySelectorAll('[name="apps"]'));
    const requestedApp = new URLSearchParams(location.search).get('app');
    const requestedChoice = apps.find(item => item.value === requestedApp);
    if (requestedChoice) requestedChoice.checked = true;
    const status = document.getElementById('beta-status');
    const submit = document.getElementById('beta-submit');
    const android = form.querySelector('[name=platforms][value=android]');
    const playConsent = form.elements.playTesterConsent;
    const syncPlay = () => {
      if (!playConsent) return;
      playConsent.disabled = !android.checked;
      if (!android.checked) playConsent.checked = false;
    };
    android.addEventListener('change', syncPlay);
    syncPlay();
    const syncAll = () => {
      const count = apps.filter(item => item.checked).length;
      all.checked = count === apps.length;
      all.indeterminate = count > 0 && count < apps.length;
    };
    all.addEventListener('change', () => {
      apps.forEach(item => { item.checked = all.checked; });
      syncAll();
    });
    apps.forEach(item => item.addEventListener('change', syncAll));
    document.querySelectorAll('[data-beta-app]').forEach(link => {
      link.addEventListener('click', () => {
        const choice = apps.find(item => item.value === link.dataset.betaApp);
        if (!choice) return;
        choice.checked = true;
        message(status, '');
        document.getElementById('beta-email').focus({preventScroll:true});
        syncAll();
      });
    });
    syncAll();
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (submit.disabled) return;
      const selected = apps.filter(item => item.checked).map(item => item.value);
      if (!selected.length) {
        message(status, 'Choose at least one app to test.', true);
        apps[0].focus();
        return;
      }
      if (!form.reportValidity()) return;
      submit.disabled = true;
      submit.textContent = 'Registering…';
      message(status, '');
      try {
        const result = await request('signup', {
          email: form.elements.email.value.trim(), apps: selected,
          platforms: Array.from(form.querySelectorAll('[name="platforms"]:checked')).map(item => item.value),
          consent: form.elements.consent.checked, website: form.elements.website.value,
          playTesterConsent: android.checked && playConsent?.checked === true, playConsentVersion: '2026-12-16-play-v1',
        });
        message(status, result.message);
        status.scrollIntoView({block:'nearest'});
        form.reset();
        syncAll();
        syncPlay();
      } catch (error) {
        message(status, error.name === 'TimeoutError' ? 'The request timed out. Check your inbox before trying again.' : error.message || 'Registration failed. Please try again.', true);
        status.scrollIntoView({block:'nearest'});
      } finally {
        submit.disabled = false;
        submit.textContent = 'Register my interest';
      }
    });
  }

  const preference = document.getElementById('beta-preference');
  if (!preference) return;
  const heading = document.getElementById('preference-heading');
  const intro = document.getElementById('preference-intro');
  const button = document.getElementById('preference-submit');
  const status = document.getElementById('preference-status');
  let match;
  function showPreference() {
    match = /^#(confirm|unsubscribe)=([a-f0-9]{64})\.([a-f0-9]{64})$/.exec(location.hash);
    message(status, '');
    if (!match) {
      heading.textContent = 'Link unavailable';
      intro.textContent = 'This link is incomplete. Return to the beta signup form to register or change your preferences.';
      button.hidden = true;
      return;
    }
    const action = match[1];
    heading.textContent = action === 'confirm' ? 'Confirm your beta registration' : 'Unsubscribe from beta emails';
    intro.textContent = action === 'confirm'
      ? 'Confirm your email to activate your selected-app testing and launch updates.'
      : 'This will stop all Unite A Gamer beta invitations, testing and launch update emails for this address.';
    button.textContent = action === 'confirm' ? 'Confirm email address' : 'Unsubscribe';
    button.hidden = false;
  }
  showPreference();
  window.addEventListener('hashchange', showPreference);
  preference.addEventListener('submit', async event => {
    event.preventDefault();
    if (button.disabled || !match) return;
    const current = match;
    button.disabled = true;
    const original = button.textContent;
    button.textContent = 'Please wait…';
    try {
      const result = await request(current[1], {id:current[2], token:current[3]});
      if (match !== current) return;
      message(status, result.message);
      button.hidden = true;
      history.replaceState(null, '', location.pathname);
    } catch (error) {
      if (match === current) message(status, error.message || 'We could not complete your request.', true);
    } finally {
      button.disabled = false;
      if (match === current) button.textContent = original;
    }
  });
})();
