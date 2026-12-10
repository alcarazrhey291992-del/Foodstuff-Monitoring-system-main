(() => {
  const landing = document.getElementById("landingScreen");
  const authScreen = document.getElementById("authScreen");
  const openSignIn = document.getElementById("openSignInButton");
  const authMessage = document.getElementById("authMessage");
  let authApp;
  let startupMessage = "Loading sign-in…";

  openSignIn.addEventListener("click", () => {
    if (authApp) {
      authApp.showAuthMode("login", authMessage.textContent);
    } else {
      landing.hidden = true;
      authScreen.hidden = false;
      authMessage.textContent = startupMessage;
    }
    document.getElementById("authTitle").focus();
  });

  document.getElementById("backToLandingButton").addEventListener("click", () => {
    authScreen.hidden = true;
    landing.hidden = false;
    openSignIn.focus();
  });

  authScreen.addEventListener("submit", event => {
    if (authApp) return;
    event.preventDefault();
    authMessage.textContent = startupMessage;
  });

  import("./app.js").then(app => {
    authApp = app;
    if (authMessage.textContent === startupMessage) authMessage.textContent = "";
  }).catch(error => {
    console.error("Unable to load the application", error);
    startupMessage = "Sign-in could not load. Check your connection and reload the page.";
    if (!authScreen.hidden) authMessage.textContent = startupMessage;
  });
})();
