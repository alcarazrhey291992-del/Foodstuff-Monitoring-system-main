(() => {
  const landing = document.getElementById("landingScreen");
  const authScreen = document.getElementById("authScreen");
  const openSignIn = document.getElementById("openSignInButton");
  const authMessage = document.getElementById("authMessage");
  let authApp;
  let startupMessage = "Loading sign-in…";

  function showSignIn() {
    if (authApp) {
      authApp.showAuthMode("login", authMessage.textContent);
    } else {
      landing.hidden = true;
      authScreen.hidden = false;
      authMessage.textContent = startupMessage;
    }
    document.getElementById("authTitle").focus();
  }

  openSignIn.addEventListener("click", event => {
    event.preventDefault();
    showSignIn();
  });

  document.getElementById("backToLandingButton").addEventListener("click", event => {
    event.preventDefault();
    authScreen.hidden = true;
    landing.hidden = false;
    openSignIn.focus();
  });

  authScreen.addEventListener("submit", event => {
    if (authApp) return;
    event.preventDefault();
    authMessage.textContent = startupMessage;
  });

  if (window.location.hash === "#authScreen" || window.location.hash === "#landingScreen") {
    if (window.location.hash === "#authScreen") showSignIn();
    window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
  }
  document.documentElement.classList.add("sign-in-entry-ready");

  import("./app.js?v=2").then(app => {
    authApp = app;
    if (authMessage.textContent === startupMessage) authMessage.textContent = "";
  }).catch(error => {
    console.error("Unable to load the application", error);
    startupMessage = "Sign-in could not load. Check your connection and reload the page.";
    if (!authScreen.hidden) authMessage.textContent = startupMessage;
  });
})();
