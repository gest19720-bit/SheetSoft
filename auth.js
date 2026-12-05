// Sign in, create accounts, and recover passwords with Supabase Auth.
const authForm = document.querySelector("#auth-form");
const feedback = document.querySelector("#form-message");
const authPage = document.body.dataset.authPage;
const supabaseClient = window.sheetSoftSupabase;

function showMessage(message, isInformation) {
  feedback.textContent = message;
  feedback.classList.toggle("is-info", Boolean(isInformation));
}

function clearMessage() {
  feedback.textContent = "";
  feedback.classList.remove("is-info");
}

function setFormBusy(isBusy, buttonText) {
  const submitButton = authForm.querySelector("[type='submit']");
  submitButton.disabled = isBusy;
  submitButton.classList.toggle("is-loading", isBusy);
  submitButton.querySelector("span").textContent = isBusy ? "…" : "↗";
  submitButton.childNodes[0].textContent = isBusy ? buttonText : submitButton.dataset.originalText;
}

function getSignUpErrorMessage(error) {
  const code = String(error.code || "").toLowerCase();
  const message = String(error.message || "");
  const lowerMessage = message.toLowerCase();
  const isLocalDevelopment = ["localhost", "127.0.0.1"].includes(window.location.hostname);

  console.error("Supabase sign-up request failed", {
    code: error.code || "unknown",
    status: error.status || "unknown",
    message: message || "No message returned"
  });

  if (code === "email_address_not_authorized" || lowerMessage.includes("email address not authorized")) {
    return "Supabase’s default email service only sends to addresses on your project’s team. Add this address to the team for testing, or configure custom SMTP to allow normal signups.";
  }

  if (lowerMessage.includes("for security purposes") && lowerMessage.includes("request this after")) {
    return "Supabase sent your confirmation email recently. Wait about one minute before requesting another. Check your inbox and spam folder for the first email, then confirm your account and sign in.";
  }

  if (code === "over_email_send_rate_limit" || lowerMessage.includes("email rate limit exceeded")) {
    return "Supabase’s default email limit has been reached. Wait before retrying, or configure custom SMTP for signup emails.";
  }

  if (code === "signup_disabled" || lowerMessage.includes("signup is disabled")) {
    return "Email signup is disabled in this Supabase project. Enable signups under Authentication settings.";
  }

  if (lowerMessage.includes("database error saving new user")) {
    return "Supabase could not save the new Auth user. Check Authentication logs and any database triggers attached to auth.users.";
  }

  if (code === "weak_password" || lowerMessage.includes("password should be at least")) {
    return "Supabase rejected this password. Choose a longer password that meets the project’s password rules.";
  }

  if (isLocalDevelopment) {
    const detail = message || "Supabase returned no error details.";
    return `Supabase sign-up failed${error.code ? ` (${error.code})` : ""}: ${detail}`;
  }

  return "We could not create your account. Check Supabase Authentication logs for the request details.";
}

const submitButton = authForm.querySelector("[type='submit']");
submitButton.dataset.originalText = submitButton.childNodes[0].textContent.trim();

document.querySelectorAll("[data-password-toggle]").forEach(function (button) {
  button.addEventListener("click", function () {
    const passwordInput = document.querySelector(`#${button.dataset.passwordToggle}`);
    const passwordIsVisible = passwordInput.type === "text";
    const fieldName = passwordInput.id === "confirm-password" ? "confirmation password" : "password";

    passwordInput.type = passwordIsVisible ? "password" : "text";
    button.textContent = passwordIsVisible ? "Show" : "Hide";
    button.setAttribute("aria-pressed", String(!passwordIsVisible));
    button.setAttribute("aria-label", passwordIsVisible ? `Show ${fieldName}` : `Hide ${fieldName}`);
  });
});

authForm.addEventListener("input", clearMessage);

authForm.addEventListener("submit", async function (event) {
  event.preventDefault();
  clearMessage();

  if (!authForm.checkValidity()) {
    authForm.reportValidity();
    return;
  }

  if (!supabaseClient) {
    showMessage("The Supabase connection did not load. Check your internet connection and reload this page.", false);
    return;
  }

  const email = document.querySelector("#email").value.trim();
  const password = document.querySelector("#password").value;
  setFormBusy(true, authPage === "signup" ? "Creating account" : "Signing in");

  try {
    if (authPage === "signup") {
      const fullName = document.querySelector("#full-name").value.trim();
      const confirmation = document.querySelector("#confirm-password").value;

      if (password.length < 8) {
        showMessage("Use at least 8 characters for your password.", false);
        document.querySelector("#password").focus();
        setFormBusy(false);
        return;
      }

      if (password !== confirmation) {
        showMessage("Those passwords do not match. Check both fields and try again.", false);
        document.querySelector("#confirm-password").focus();
        setFormBusy(false);
        return;
      }

      const confirmationUrl = new URL("app.html", window.location.href).href;
      const { data, error } = await supabaseClient.auth.signUp({
        email: email,
        password: password,
        options: {
          data: { full_name: fullName },
          emailRedirectTo: confirmationUrl
        }
      });

      if (error) {
        showMessage(getSignUpErrorMessage(error), false);
        setFormBusy(false);
        return;
      }

      if (data.session) {
        showMessage("Your account is ready. Opening your workspace…", true);
        window.location.replace("app.html");
        return;
      }

      showMessage("Check your inbox to continue. If this address can register, Supabase will send a confirmation email.", true);
      setFormBusy(false);
      return;
    }

    const { data, error } = await supabaseClient.auth.signInWithPassword({
      email: email,
      password: password
    });

    if (error || !data.session) {
      showMessage("We could not sign you in with those details. Check your email and password, then try again.", false);
      setFormBusy(false);
      return;
    }

    showMessage("Signed in. Opening your workspace…", true);
    window.location.replace("app.html");
  } catch (error) {
    showMessage("We could not reach Supabase. Check your connection and try again.", false);
    setFormBusy(false);
  }
});

const recoveryLink = document.querySelector("#forgot-password");
if (recoveryLink) {
  recoveryLink.addEventListener("click", async function (event) {
    event.preventDefault();
    clearMessage();

    const emailInput = document.querySelector("#email");
    const email = emailInput.value.trim();
    if (!emailInput.checkValidity() || !email) {
      showMessage("Enter your account email first. We’ll send a reset link if it can be used.", false);
      emailInput.focus();
      return;
    }

    if (!supabaseClient) {
      showMessage("The Supabase connection did not load. Check your internet connection and reload this page.", false);
      return;
    }

    recoveryLink.setAttribute("aria-disabled", "true");
    try {
      const redirectUrl = new URL("update-password.html", window.location.href).href;
      const { error } = await supabaseClient.auth.resetPasswordForEmail(email, {
        redirectTo: redirectUrl
      });

      if (error) {
        showMessage("We could not request a password reset. Check your connection and try again.", false);
      } else {
        showMessage("If this email belongs to an account, a password reset link will arrive shortly.", true);
      }
    } catch (error) {
      showMessage("We could not reach Supabase. Check your connection and try again.", false);
    }
    recoveryLink.removeAttribute("aria-disabled");
  });
}

if (authPage === "update-password") {
  const passwordStatus = document.querySelector("#recovery-status");
  const passwordFields = document.querySelector("#password-fields");
  const updateInputs = passwordFields.querySelectorAll("input");
  updateInputs.forEach(function (input) {
    input.disabled = true;
  });
  submitButton.disabled = true;

  if (!supabaseClient) {
    passwordStatus.textContent = "The Supabase connection did not load. Check your internet connection and reopen your reset link.";
    passwordFields.hidden = true;
  } else {
    supabaseClient.auth.getSession().then(function (result) {
      if (result.error || !result.data.session) {
        passwordStatus.textContent = "This password reset link is missing or expired. Request a new link from the sign-in page.";
        passwordFields.hidden = true;
      } else {
        passwordStatus.textContent = "Choose a new password for your SheetSoft account.";
        passwordFields.hidden = false;
        updateInputs.forEach(function (input) {
          input.disabled = false;
        });
        submitButton.disabled = false;
      }
    }).catch(function () {
      passwordStatus.textContent = "We could not check this reset link. Reopen the link after checking your internet connection.";
      passwordFields.hidden = true;
    });

    authForm.addEventListener("submit", async function (event) {
      event.preventDefault();
      clearMessage();

      if (!authForm.checkValidity()) {
        authForm.reportValidity();
        return;
      }

      const newPassword = document.querySelector("#password").value;
      const confirmation = document.querySelector("#confirm-password").value;
      if (newPassword !== confirmation) {
        showMessage("Those passwords do not match. Check both fields and try again.", false);
        document.querySelector("#confirm-password").focus();
        return;
      }

      setFormBusy(true, "Updating password");
      try {
        const { error } = await supabaseClient.auth.updateUser({ password: newPassword });
        if (error) {
          showMessage("We could not update your password. Request a new reset link and try again.", false);
          setFormBusy(false);
          return;
        }

        showMessage("Your password has been updated. Taking you to sign in…", true);
        await supabaseClient.auth.signOut();
        window.location.replace("login.html");
      } catch (error) {
        showMessage("We could not reach Supabase. Check your connection and try again.", false);
        setFormBusy(false);
      }
    });
  }
} else if (supabaseClient) {
  supabaseClient.auth.getSession().then(function (result) {
    if (!result.error && result.data.session) {
      window.location.replace("app.html");
    }
  });
} else {
  showMessage("The Supabase connection did not load. Check your internet connection and reload this page.", false);
}
