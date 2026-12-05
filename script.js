// Keep the mobile menu simple: open it when the visitor taps the menu button.
const menuButton = document.querySelector(".menu-toggle");
const siteNavigation = document.querySelector(".site-nav");

menuButton.addEventListener("click", function () {
  const menuIsOpen = menuButton.getAttribute("aria-expanded") === "true";

  menuButton.setAttribute("aria-expanded", String(!menuIsOpen));
  menuButton.setAttribute("aria-label", menuIsOpen ? "Open menu" : "Close menu");
  siteNavigation.classList.toggle("is-open", !menuIsOpen);
});

// Close the mobile menu after a visitor chooses one of its links.
const navigationLinks = siteNavigation.querySelectorAll("a");

navigationLinks.forEach(function (link) {
  link.addEventListener("click", function () {
    menuButton.setAttribute("aria-expanded", "false");
    menuButton.setAttribute("aria-label", "Open menu");
    siteNavigation.classList.remove("is-open");
  });
});

// Reveal page sections as they enter the screen. If this browser does not
// support the observer, the content stays visible instead of disappearing.
const revealItems = document.querySelectorAll(".reveal");
const motionIsReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

if ("IntersectionObserver" in window && !motionIsReduced) {
  const revealObserver = new IntersectionObserver(function (entries, observer) {
    entries.forEach(function (entry) {
      if (entry.isIntersecting) {
        entry.target.classList.add("is-visible");
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.12 });

  revealItems.forEach(function (item) {
    revealObserver.observe(item);
  });
} else {
  revealItems.forEach(function (item) {
    item.classList.add("is-visible");
  });
}
