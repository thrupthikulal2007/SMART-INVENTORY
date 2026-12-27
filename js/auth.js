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
    if (!button.dataset.originalText) {
      button.dataset.originalText = button.textContent;
    }
    button.textContent = text;
    button.disabled = true;
  } else {
    button.textContent = button.dataset.originalText || text;
    delete button.dataset.originalText;
    button.disabled = false;
  }
}

function getAuthRedirectUrl(targetPath) {
  const cleanPath = targetPath.startsWith("/") ? targetPath : "/" + targetPath;
  if (!window.location.origin || window.location.origin === "null" || window.location.protocol === "file:") {
    return "http://localhost:3000" + cleanPath;
  }
  return window.location.origin + cleanPath;
}

function formatAuthEmailError(err, fallbackMsg) {
  const raw = String(err?.message || "");
  const lower = raw.toLowerCase();
  if (lower.includes("rate limit") || err?.status === 429) {
    return "⚠️ Email sending limit reached on Supabase's default mailer (2 emails/hour limit). Wait a bit, or configure Custom SMTP in Supabase Dashboard → Authentication → SMTP Settings for unlimited delivery.";
  }
  return raw || fallbackMsg;
}

// ── Password Strength Evaluation ─────────────────────────────────
function calculatePasswordStrength(password) {
  if (!password || password.length < 8) return { score: 1, text: "Weak (min 8 chars)", class: "weak" };
  let score = 0;
  if (password.length >= 8) score++;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score++;
  if (/[0-9]/.test(password)) score++;
  if (/[^A-Za-z0-9]/.test(password)) score++;

  if (score <= 1) return { score: 1, text: "Weak - add numbers & letters", class: "weak" };
  if (score === 2 || score === 3) return { score: 2, text: "Medium - good password", class: "medium" };
  return { score: 3, text: "Strong password! 💪", class: "strong" };
}

function bindPasswordStrengthMeter(inputId, fillId, textId) {
  const input = document.getElementById(inputId);
  const fill = document.getElementById(fillId);
  const text = document.getElementById(textId);
  if (!input || !fill || !text) return;

  input.addEventListener("input", () => {
    const val = input.value;
    if (!val) {
      fill.className = "password-strength-fill";
      fill.style.width = "0%";
      text.textContent = "Password strength: too short";
      return;
    }
    const res = calculatePasswordStrength(val);
    fill.className = "password-strength-fill " + res.class;
    text.textContent = `Strength: ${res.text}`;
  });
}

// ── Show / Hide Password Toggle ──────────────────────────────────
function setupPasswordToggles() {
  document.querySelectorAll(".password-toggle-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const targetId = btn.dataset.target;
      const input = document.getElementById(targetId);
      if (!input) return;

      if (input.type === "password") {
        input.type = "text";
        btn.textContent = "🙈";
        btn.title = "Hide password";
      } else {
        input.type = "password";
        btn.textContent = "👁️";
        btn.title = "Show password";
      }
    });
  });
}

document.addEventListener("DOMContentLoaded", async () => {
  const client = authClient();

  // Initialize eye toggles
  setupPasswordToggles();

  // Initialize strength meters on register and reset pages
  bindPasswordStrengthMeter("regPassword", "passwordStrengthFill", "passwordStrengthText");
  bindPasswordStrengthMeter("resetPassword", "passwordStrengthFill", "passwordStrengthText");

  if (!client) {
    showAuthMessage(
      window.storeWiseSupabaseError ||
        "Supabase is not configured. Check js/config.js.",
      "error"
    );
    return;
  }

  // --- Handle auth state changes and redirects ---
  const hashParams = new URLSearchParams(
    (window.location.hash || "").replace(/^#/, "")
  );
  const queryParams = new URLSearchParams(window.location.search || "");

  const codeParam = queryParams.get("code");
  const authType = hashParams.get("type") || queryParams.get("type");
  const hasAccessToken = hashParams.has("access_token");

  const isResetPage = !!document.getElementById("resetPasswordForm");
  const isLoginPage = !!document.getElementById("loginForm");
  const isRegisterPage = !!document.getElementById("registerForm");

  const cleanUrl = () => {
    try {
      window.history.replaceState(null, "", window.location.pathname);
    } catch (e) {}
  };

  // Listen to Supabase Auth state changes (the official and most reliable way)
  client.auth.onAuthStateChange(async (event, currentSession) => {
    if (event === "PASSWORD_RECOVERY") {
      cleanUrl();
      if (isResetPage) {
        showAuthMessage("Identity verified! Please set your new password below.", "success");
        const form = document.getElementById("resetPasswordForm");
        if (form) {
          form.querySelectorAll("input, button").forEach((el) => (el.disabled = false));
        }
      } else {
        window.location.replace("reset-password.html");
      }
    } else if (event === "SIGNED_IN") {
      cleanUrl();
      if (isLoginPage) {
        showAuthMessage("🎉 Email verified successfully! Opening dashboard…", "success");
        setTimeout(() => window.location.replace("index.html"), 900);
      }
    }
  });

  // Verify URL tokens, PKCE callbacks, token_hash OTP links, or error codes
  (async function verifyUrlTokens() {
    // 1. Check for URL error descriptions sent by Supabase
    const errorDesc = queryParams.get("error_description") || hashParams.get("error_description");
    const errorMsg = queryParams.get("error") || hashParams.get("error");
    const errorCode = queryParams.get("error_code") || hashParams.get("error_code");
    if (errorDesc || errorMsg) {
      cleanUrl();
      const decoded = decodeURIComponent(String(errorDesc || errorMsg).replace(/\+/g, " "));
      showAuthMessage(`⚠️ Verification error: ${decoded}`, "error");
      if (isLoginPage && (errorCode === "otp_expired" || decoded.toLowerCase().includes("expired") || decoded.toLowerCase().includes("invalid"))) {
        const box = document.getElementById("loginResendBox");
        if (box) box.style.display = "block";
      }
      return;
    }

    // 2. Handle token_hash confirmation/recovery links (if custom email template is used)
    const tokenHash = queryParams.get("token_hash");
    if (tokenHash && authType) {
      try {
        const { error: otpErr } = await client.auth.verifyOtp({
          token_hash: tokenHash,
          type: authType
        });
        if (otpErr) throw otpErr;
        cleanUrl();
        if (authType === "recovery" && isResetPage) {
          showAuthMessage("Identity verified! Please set your new password below.", "success");
          return;
        }
        if (isLoginPage) {
          showAuthMessage("🎉 Email confirmed! Redirecting to dashboard…", "success");
          setTimeout(() => window.location.replace("index.html"), 800);
          return;
        }
      } catch (otpErr) {
        cleanUrl();
        showAuthMessage(`⚠️ Confirmation link failed: ${otpErr.message || "Link invalid or expired."}`, "error");
        const box = document.getElementById("loginResendBox");
        if (box) box.style.display = "block";
        return;
      }
    }

    // 3. Check current session or exchange PKCE code if needed
    let { data: sessionData } = await client.auth.getSession();
    let existingSession = sessionData?.session;

    if (codeParam && !existingSession) {
      try {
        const { data: exchData, error: exchErr } = await client.auth.exchangeCodeForSession(codeParam);
        if (!exchErr && exchData?.session) {
          existingSession = exchData.session;
        }
      } catch {
        // Already exchanged by detectSessionInUrl or invalid code
      }
    }

    if (codeParam || hasAccessToken || authType === "signup") {
      if (existingSession && isLoginPage) {
        cleanUrl();
        showAuthMessage("🎉 Email confirmed! Redirecting to dashboard…", "success");
        setTimeout(() => window.location.replace("index.html"), 800);
      } else if (isResetPage && (existingSession || authType === "recovery")) {
        cleanUrl();
        showAuthMessage("Identity verified. You can update your password below.", "success");
      }
    } else if (isResetPage && existingSession) {
      showAuthMessage("Identity verified. You can update your password below.", "success");
    }
  })();

  if (queryParams.get("confirmed") === "1" && isLoginPage) {
    showAuthMessage("🎉 Email confirmed! You can now sign in.", "success");
  }

  // ── 1. LOGIN FORM (Prompt 3: Supports Email OR Username) ─────────
  const loginForm = document.getElementById("loginForm");
  const loginButton = document.getElementById("loginButton");

  // Check lockout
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
      const remainingSeconds = getRemainingLockoutSeconds();
      if (remainingSeconds > 0) {
        showAuthMessage(`🔒 Account login is locked. Please wait ${remainingSeconds}s.`, "error");
        button.disabled = true;
        return;
      }

      const data = new FormData(loginForm);
      const identifier = String(data.get("email_or_username") || "").trim();
      const password = String(data.get("password") || "");

      if (!identifier) {
        showAuthMessage("Please enter your email address or username.", "error");
        return;
      }
      if (!password) {
        showAuthMessage("Please enter your password.", "error");
        return;
      }

      setButtonLoading(button, true, "Signing in...");
      showAuthMessage("");

      try {
        let emailToUse = identifier;

        // If identifier is a username (no '@'), look up email from profiles
        if (!identifier.includes("@")) {
          const { data: profileMatch, error: profileErr } = await client
            .from("profiles")
            .select("email")
            .ilike("username", identifier)
            .maybeSingle();

          if (profileErr || !profileMatch || !profileMatch.email) {
            throw new Error(`No account found with username "${identifier}". Please check or sign in using your registered email.`);
          }
          emailToUse = profileMatch.email;
        }

        const { error } = await client.auth.signInWithPassword({
          email: emailToUse,
          password
        });

        if (error) {
          // Provide friendly message + quick resend option for unconfirmed emails
          if (error.message.toLowerCase().includes("email not confirmed")) {
            const lBox = document.getElementById("loginResendBox");
            const lEmail = document.getElementById("loginResendEmail");
            if (lEmail && emailToUse.includes("@")) lEmail.value = emailToUse;
            if (lBox) lBox.style.display = "block";
            throw new Error("Your email address is not confirmed yet. Check your Inbox/Spam or click 'Resend Link' below.");
          }
          throw error;
        }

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
              showAuthMessage(`🚨 Login locked for ${countdown} seconds.`, "error");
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

  // ── Forgot Password Section Toggle & Request ─────────────────────
  const toggleForgotBtn = document.getElementById("toggleForgotBtn");
  const forgotSection = document.getElementById("forgotSection");
  const sendResetBtn = document.getElementById("sendResetBtn");
  const forgotEmailInput = document.getElementById("forgotEmailInput");
  const forgotTimer = document.getElementById("forgotTimer");

  if (toggleForgotBtn && forgotSection) {
    toggleForgotBtn.addEventListener("click", () => {
      forgotSection.classList.toggle("active");
      if (forgotSection.classList.contains("active") && forgotEmailInput) {
        // Prefill email from login input if present
        const loginInp = document.querySelector('input[name="email_or_username"]');
        if (loginInp && loginInp.value.includes("@")) {
          forgotEmailInput.value = loginInp.value.trim();
        }
        forgotEmailInput.focus();
      }
    });
  }

  let forgotCooldown = 0;
  if (sendResetBtn && forgotEmailInput) {
    sendResetBtn.addEventListener("click", async () => {
      const email = forgotEmailInput.value.trim();
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        showAuthMessage("Please enter a valid registered email address for password reset.", "error");
        forgotEmailInput.focus();
        return;
      }

      if (forgotCooldown > 0) return;

      sendResetBtn.disabled = true;
      showAuthMessage("Sending password reset email...");

      try {
        const { error } = await client.auth.resetPasswordForEmail(email, {
          redirectTo: window.location.origin + "/reset-password.html"
        });

        if (error) throw error;

        showAuthMessage(
          "Password reset link sent! Check your inbox and spam folder. Click the link to set your new password.",
          "success"
        );

        // 60-second cooldown
        forgotCooldown = 60;
        sendResetBtn.disabled = true;
        const interval = setInterval(() => {
          forgotCooldown--;
          if (forgotCooldown > 0) {
            if (forgotTimer) forgotTimer.textContent = `You can request another link in ${forgotCooldown}s`;
          } else {
            clearInterval(interval);
            sendResetBtn.disabled = false;
            if (forgotTimer) forgotTimer.textContent = "";
          }
        }, 1000);
      } catch (error) {
        showAuthMessage(error.message || "Could not send password reset email.", "error");
        sendResetBtn.disabled = false;
      }
    });
  }

  // Shared helper for sending/resending signup verification with safe cooldown
  function bindResendButton(btn, timerEl, getEmailFn) {
    if (!btn) return { startCooldown: () => {} };
    let cooldown = 0;
    let intervalId = null;

    function startCooldown(seconds = 60) {
      if (intervalId) clearInterval(intervalId);
      cooldown = seconds;
      btn.disabled = true;
      if (timerEl) timerEl.textContent = `You can request another email in ${cooldown}s`;

      intervalId = setInterval(() => {
        cooldown--;
        if (cooldown > 0) {
          if (timerEl) timerEl.textContent = `You can request another email in ${cooldown}s`;
        } else {
          clearInterval(intervalId);
          intervalId = null;
          btn.disabled = false;
          if (timerEl) timerEl.textContent = "";
        }
      }, 1000);
    }

    btn.addEventListener("click", async () => {
      const targetEmail = String(getEmailFn() || "").trim().toLowerCase();
      if (!targetEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail)) {
        showAuthMessage("Please enter a valid email address first.", "error");
        return;
      }
      if (cooldown > 0) return;

      btn.disabled = true;
      showAuthMessage(`Sending confirmation email to ${targetEmail}…`);
      const redirectUrl = getAuthRedirectUrl("/login.html");

      try {
        const { error } = await client.auth.resend({
          type: "signup",
          email: targetEmail,
          options: { emailRedirectTo: redirectUrl }
        });

        if (error) throw error;

        showAuthMessage(
          `Confirmation email requested for ${targetEmail}. This link is valid for 5 minutes. Check Inbox & Spam (if already confirmed earlier, please Sign in).`,
          "success"
        );
        startCooldown(60);
      } catch (err) {
        showAuthMessage(formatAuthEmailError(err, "Failed to resend verification email."), "error");
        btn.disabled = false;
      }
    });

    return { startCooldown };
  }

  // Login page Resend Verification handler
  const loginResendBtn = document.getElementById("loginResendBtn");
  const loginResendTimer = document.getElementById("loginResendTimer");
  const loginResendEmail = document.getElementById("loginResendEmail");
  bindResendButton(loginResendBtn, loginResendTimer, () => {
    const inpVal = loginResendEmail?.value?.trim();
    if (inpVal) return inpVal;
    const mainInp = document.querySelector('input[name="email_or_username"]')?.value?.trim();
    return mainInp && mainInp.includes("@") ? mainInp : "";
  });

  // ── 2. REGISTRATION FORM (Prompt 2: 6 Fields & Verification) ─────
  const registerForm = document.getElementById("registerForm");
  const resendBox = document.getElementById("resendBox");
  const resendBtn = document.getElementById("resendVerificationBtn");
  const resendTimer = document.getElementById("resendTimer");
  let lastRegisteredEmail = "";

  const regResendCtrl = bindResendButton(resendBtn, resendTimer, () => {
    return (
      lastRegisteredEmail ||
      registerForm?.querySelector('input[name="email"]')?.value?.trim() ||
      ""
    );
  });

  if (registerForm) {
    registerForm.addEventListener("submit", async (event) => {
      event.preventDefault();

      const button = document.getElementById("registerButton");
      const data = new FormData(registerForm);

      const fullName = String(data.get("full_name") || "").trim();
      const shopName = String(data.get("shop_name") || "").trim();
      const username = String(data.get("username") || "").trim().toLowerCase();
      const email = String(data.get("email") || "").trim().toLowerCase();
      const password = String(data.get("password") || "");
      const confirmPassword = String(data.get("confirm_password") || "");

      // Validate all 6 fields
      if (!fullName) {
        showAuthMessage("Please enter your full name.", "error");
        return;
      }
      if (!shopName) {
        showAuthMessage("Please enter your shop or store name.", "error");
        return;
      }
      if (!/^[a-z0-9_]{3,30}$/.test(username)) {
        showAuthMessage("Username must be 3–30 characters using letters, numbers, or underscores.", "error");
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        showAuthMessage("Please enter a valid email address.", "error");
        return;
      }
      if (password.length < 8) {
        showAuthMessage("Password must be at least 8 characters long.", "error");
        return;
      }
      if (password !== confirmPassword) {
        showAuthMessage("Passwords do not match. Please verify both password fields.", "error");
        return;
      }

      setButtonLoading(button, true, "Checking details...");
      showAuthMessage("");

      try {
        // 1. Best-effort check if username is already taken
        const { data: existingUser } = await client
          .from("profiles")
          .select("username")
          .ilike("username", username)
          .maybeSingle();

        if (existingUser) {
          throw new Error(`Username "${username}" is already taken. Please choose another.`);
        }

        setButtonLoading(button, true, "Creating account...");

        const redirectUrl = getAuthRedirectUrl("/login.html");

        // 2. Perform Supabase Sign Up
        const { data: result, error } = await client.auth.signUp({
          email,
          password,
          options: {
            data: {
              full_name: fullName,
              shop_name: shopName,
              username
            },
            emailRedirectTo: redirectUrl
          }
        });

        if (error) throw error;

        lastRegisteredEmail = email;

        // If account already existed (identities is empty []), request a resend if still unconfirmed
        if (result.user && Array.isArray(result.user.identities) && result.user.identities.length === 0) {
          showAuthMessage(`Account already exists for ${email}. Checking confirmation status…`);
          const { error: resendErr } = await client.auth.resend({
            type: "signup",
            email,
            options: { emailRedirectTo: redirectUrl }
          });

          if (resendBox) resendBox.style.display = "block";

          if (resendErr) {
            throw new Error(formatAuthEmailError(resendErr, `Email already registered. Please sign in or use Forgot password.`));
          }

          showAuthMessage(
            `An account already exists for ${email}. If unconfirmed, a verification email was requested (valid for 5 minutes — check Inbox & Spam). If already confirmed earlier, please Sign in.`,
            "success"
          );
          regResendCtrl.startCooldown(60);
          return;
        }

        if (result.session) {
          showAuthMessage("Account created successfully! Opening dashboard…", "success");
          setTimeout(() => window.location.replace("index.html"), 700);
        } else {
          showAuthMessage(
            `✅ Confirmation email sent to ${email}! Please check your Inbox (and Spam folder) and click the link within 5 minutes to confirm your account.`,
            "success"
          );

          // Show Resend verification box with 60s countdown
          if (resendBox) resendBox.style.display = "block";
          regResendCtrl.startCooldown(60);
        }
      } catch (error) {
        showAuthMessage(formatAuthEmailError(error, "Registration failed. Please try again."), "error");
      } finally {
        setButtonLoading(button, false, "Create account");
      }
    });
  }

  // ── 3. RESET PASSWORD FORM (Prompt 3: Secure password update) ────
  const resetPasswordForm = document.getElementById("resetPasswordForm");

  if (resetPasswordForm) {
    resetPasswordForm.addEventListener("submit", async (event) => {
      event.preventDefault();

      const data = new FormData(resetPasswordForm);
      const password = String(data.get("password") || "");
      const confirmPassword = String(data.get("confirm_password") || "");

      if (password.length < 8) {
        showAuthMessage("New password must be at least 8 characters.", "error");
        return;
      }

      if (password !== confirmPassword) {
        showAuthMessage("The passwords do not match. Please verify.", "error");
        return;
      }

      const button = document.getElementById("resetSubmitBtn") || resetPasswordForm.querySelector('button[type="submit"]');
      setButtonLoading(button, true, "Updating password...");

      try {
        const { error } = await client.auth.updateUser({ password });
        if (error) throw error;

        // Sign out recovery session and redirect to login
        await client.auth.signOut();

        showAuthMessage("Password updated successfully! Redirecting to login page...", "success");
        setTimeout(() => window.location.replace("login.html"), 1500);

        resetPasswordForm.reset();
      } catch (error) {
        showAuthMessage(
          error.message || "Could not update the password. Your reset link may have expired.",
          "error"
        );
      } finally {
        setButtonLoading(button, false, "Update password");
      }
    });
  }
});
