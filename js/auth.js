const authClient = () => window.storeWiseSupabase;

// Security settings: Login Rate Limiting (Brute Force Protection)
const MAX_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 60 * 1000; // 1 minute lockout
const ATTEMPTS_KEY = "storewise_login_attempts";
const LOCKOUT_KEY = "storewise_login_lockout_until";

function getRemainingLockoutSeconds() {
  const lockoutUntil = parseInt(localStorage.getItem(LOCKOUT_KEY) || "0", 10);
  const now = Date.now();
  if (lockoutUntil > now) {
    return Math.ceil((lockoutUntil - now) / 1000);
  }
  return 0;
}

function recordFailedAttempt() {
  let attempts = parseInt(localStorage.getItem(ATTEMPTS_KEY) || "0", 10) + 1;
  localStorage.setItem(ATTEMPTS_KEY, attempts.toString());

  if (attempts >= MAX_ATTEMPTS) {
    const lockoutUntil = Date.now() + LOCKOUT_DURATION_MS;
    localStorage.setItem(LOCKOUT_KEY, lockoutUntil.toString());
    return { locked: true, remainingAttempts: 0, secondsLeft: Math.ceil(LOCKOUT_DURATION_MS / 1000) };
  }

  return { locked: false, remainingAttempts: MAX_ATTEMPTS - attempts, secondsLeft: 0 };
}

function resetLoginAttempts() {
  localStorage.removeItem(ATTEMPTS_KEY);
  localStorage.removeItem(LOCKOUT_KEY);
}

function showAuthMessage(message, type = "") {
  const element = document.getElementById("message");
  if (!element) return;

  element.textContent = message;
  element.className = "message " + type;
}

function setButtonLoading(button, loading, text) {
  if (!button) return;

  if (loading) {
    button.dataset.originalText = button.textContent;
    button.textContent = text;
    button.disabled = true;
  } else {
    button.textContent = button.dataset.originalText || text;
    button.disabled = false;
  }
}

document.addEventListener("DOMContentLoaded", () => {
  const client = authClient();

  if (!client) {
    showAuthMessage(
      window.storeWiseSupabaseError ||
        "Supabase is not configured. Check js/config.js.",
      "error"
    );
    return;
  }

  const loginForm = document.getElementById("loginForm");
  const loginButton = document.getElementById("loginButton");

  // Check if currently in lockout period
  let secondsLeft = getRemainingLockoutSeconds();
  if (secondsLeft > 0 && loginButton) {
    loginButton.disabled = true;
    showAuthMessage(`🔒 Too many failed attempts. Try again in ${secondsLeft}s.`, "error");

    const timer = setInterval(() => {
      secondsLeft = getRemainingLockoutSeconds();
      if (secondsLeft > 0) {
        showAuthMessage(`🔒 Too many failed attempts. Try again in ${secondsLeft}s.`, "error");
      } else {
        clearInterval(timer);
        resetLoginAttempts();
        loginButton.disabled = false;
        showAuthMessage("");
      }
    }, 1000);
  }

  if (loginForm) {
    loginForm.addEventListener("submit", async (event) => {
      event.preventDefault();

      const button = document.getElementById("loginButton");

      // Check lockout before attempting login
      const remainingSeconds = getRemainingLockoutSeconds();
      if (remainingSeconds > 0) {
        showAuthMessage(
          `🔒 Account login is temporarily locked. Please wait ${remainingSeconds} seconds.`,
          "error"
        );
        button.disabled = true;
        return;
      }

      const data = new FormData(loginForm);
      const email = String(data.get("email") || "").trim();
      const password = String(data.get("password") || "");

      setButtonLoading(button, true, "Signing in...");
      showAuthMessage("");

      try {
        const { error } = await client.auth.signInWithPassword({
          email,
          password
        });

        if (error) throw error;

        // Reset failed count on successful sign in
        resetLoginAttempts();
        window.location.replace("index.html");
      } catch (error) {
        const attemptResult = recordFailedAttempt();

        if (attemptResult.locked) {
          button.disabled = true;
          showAuthMessage(
            `🚨 Too many failed attempts (5/5). Login locked for ${attemptResult.secondsLeft} seconds.`,
            "error"
          );

          let countdown = attemptResult.secondsLeft;
          const interval = setInterval(() => {
            countdown = getRemainingLockoutSeconds();
            if (countdown > 0) {
              showAuthMessage(
                `🚨 Too many failed attempts. Login locked for ${countdown} seconds.`,
                "error"
              );
            } else {
              clearInterval(interval);
              resetLoginAttempts();
              button.disabled = false;
              showAuthMessage("Lockout ended. You may try logging in again.");
            }
          }, 1000);
        } else {
          showAuthMessage(
            `${error.message || "Invalid credentials."} (${attemptResult.remainingAttempts} attempts remaining)`,
            "error"
          );
        }
      } finally {
        if (getRemainingLockoutSeconds() === 0) {
          setButtonLoading(button, false, "Sign in");
        }
      }
    });
  }

  const registerForm = document.getElementById("registerForm");

  if (registerForm) {
    registerForm.addEventListener("submit", async (event) => {
      event.preventDefault();

      const button = document.getElementById("registerButton");
      const data = new FormData(registerForm);

      const fullName = String(data.get("full_name") || "").trim();
      const shopName = String(data.get("shop_name") || "").trim();
      const username = String(data.get("username") || "")
        .trim()
        .toLowerCase();
      const email = String(data.get("email") || "").trim();
      const password = String(data.get("password") || "");

      if (!/^[a-z0-9_]{3,30}$/.test(username)) {
        showAuthMessage(
          "Username must contain 3–30 letters, numbers or underscores.",
          "error"
        );
        return;
      }

      if (password.length < 8) {
        showAuthMessage(
          "Password must be at least 8 characters.",
          "error"
        );
        return;
      }

      setButtonLoading(button, true, "Creating account...");
      showAuthMessage("");

      try {
        const { data: result, error } = await client.auth.signUp({
          email,
          password,
          options: {
            data: {
              full_name: fullName,
              shop_name: shopName,
              username
            },
            emailRedirectTo: window.location.origin + "/login.html"
          }
        });

        if (error) throw error;

        if (result.session) {
          showAuthMessage("Account created. Opening StoreWise...", "success");
          window.location.replace("index.html");
        } else {
          showAuthMessage(
            "Registration submitted. If email confirmation is enabled in Supabase, confirm your email before signing in.",
            "success"
          );
        }
      } catch (error) {
        showAuthMessage(
          error.message || "Registration failed. Please try again.",
          "error"
        );
      } finally {
        setButtonLoading(button, false, "Create account");
      }
    });
  }

  const resetButton = document.getElementById("resetButton");

  if (resetButton) {
    resetButton.addEventListener("click", async () => {
      const emailInput = document.querySelector('input[name="email"]');
      const email = emailInput ? emailInput.value.trim() : "";

      if (!email) {
        showAuthMessage(
          "Enter your registered email address first.",
          "error"
        );
        if (emailInput) emailInput.focus();
        return;
      }

      resetButton.disabled = true;
      showAuthMessage("Sending password-reset email...");

      try {
        const { error } = await client.auth.resetPasswordForEmail(email, {
          redirectTo: window.location.origin + "/reset-password.html"
        });

        if (error) throw error;

        showAuthMessage(
          "If the address is registered, a password-reset email will be sent.",
          "success"
        );
      } catch (error) {
        showAuthMessage(
          error.message || "Could not request a password reset.",
          "error"
        );
      } finally {
        resetButton.disabled = false;
      }
    });
  }

  const resetPasswordForm = document.getElementById("resetPasswordForm");

  if (resetPasswordForm) {
    resetPasswordForm.addEventListener("submit", async (event) => {
      event.preventDefault();

      const data = new FormData(resetPasswordForm);
      const password = String(data.get("password") || "");
      const confirmPassword = String(data.get("confirm_password") || "");

      if (password.length < 8) {
        showAuthMessage("Use at least 8 characters for your password.", "error");
        return;
      }

      if (password !== confirmPassword) {
        showAuthMessage("The passwords do not match.", "error");
        return;
      }

      const button = resetPasswordForm.querySelector('button[type="submit"]');
      setButtonLoading(button, true, "Updating password...");

      try {
        const { error } = await client.auth.updateUser({ password });
        if (error) throw error;

        await client.auth.signOut();

        showAuthMessage(
          "Password updated. You can now sign in with your new password.",
          "success"
        );

        resetPasswordForm.reset();
      } catch (error) {
        showAuthMessage(
          error.message || "Could not update the password. Open a fresh reset link and try again.",
          "error"
        );
      } finally {
        setButtonLoading(button, false, "Update password");
      }
    });
  }
});
