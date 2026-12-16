document.addEventListener('DOMContentLoaded', () => {
  if (AppPM.isLoggedIn()) {
    window.location.href = 'index.html';
    return;
  }

  const isRegister = Boolean(document.getElementById('register-form'));
  AppPM.renderNavbar(isRegister ? 'register' : 'login');

  const alertBox = document.getElementById('auth-alert');
  const submitBtn = document.getElementById('submit-btn');

  function showAlert(message, isError = true) {
    alertBox.textContent = message;
    alertBox.className = `mb-5 rounded-xl px-4 py-3 text-sm font-medium ${
      isError
        ? 'bg-rose-50 text-rose-700 border border-rose-200'
        : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
    }`;
    alertBox.classList.remove('hidden');
  }

  const loginForm = document.getElementById('login-form');
  if (loginForm) {
    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      alertBox.classList.add('hidden');
      submitBtn.disabled = true;
      submitBtn.textContent = 'Signing in...';

      try {
        const email = document.getElementById('email').value.trim();
        const password = document.getElementById('password').value;
        const data = await AppPM.apiFetch('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
        AppPM.setAuth(data.token, data.user);
        showAlert('Welcome back! Redirecting...', false);
        setTimeout(() => {
          window.location.href = 'index.html';
        }, 350);
      } catch (err) {
        showAlert(err.message, true);
        submitBtn.disabled = false;
        submitBtn.textContent = 'Sign In';
      }
    });
  }

  const registerForm = document.getElementById('register-form');
  if (registerForm) {
    registerForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      alertBox.classList.add('hidden');
      submitBtn.disabled = true;
      submitBtn.textContent = 'Creating account...';

      try {
        const name = document.getElementById('name').value.trim();
        const email = document.getElementById('email').value.trim();
        const password = document.getElementById('password').value;
        const data = await AppPM.apiFetch('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({ name, email, password }),
        });
        AppPM.setAuth(data.token, data.user);
        showAlert('Account created! Redirecting...', false);
        setTimeout(() => {
          window.location.href = 'index.html';
        }, 350);
      } catch (err) {
        showAlert(err.message, true);
        submitBtn.disabled = false;
        submitBtn.textContent = 'Create Account';
      }
    });
  }
});
