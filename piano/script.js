(() => {
  const LANG_KEY = "piano-lang";

  function currentLang() {
    return document.documentElement.lang === "zh-Hant" ? "zh-Hant" : "en";
  }

  function applyI18n(lang) {
    const useEn = lang === "en";
    document.documentElement.lang = useEn ? "en" : "zh-Hant";

    const title = document.querySelector("title");
    if (title) {
      const next = title.getAttribute(useEn ? "data-copy-en" : "data-copy-zh");
      if (next) document.title = next;
    }

    const meta = document.querySelector('meta[name="description"]');
    if (meta) {
      const next = meta.getAttribute(useEn ? "data-copy-en" : "data-copy-zh");
      if (next) meta.setAttribute("content", next);
    }

    document.querySelectorAll("[data-aria-en]").forEach((el) => {
      const value = el.getAttribute(useEn ? "data-aria-en" : "data-aria-zh");
      if (value) el.setAttribute("aria-label", value);
    });

    document.querySelectorAll("[data-alt-en]").forEach((el) => {
      const value = el.getAttribute(useEn ? "data-alt-en" : "data-alt-zh");
      if (value) el.setAttribute("alt", value);
    });

    document.querySelectorAll(".lang-option").forEach((btn) => {
      btn.setAttribute("aria-current", btn.getAttribute("data-lang") === document.documentElement.lang ? "true" : "false");
    });
  }

  function setLang(lang) {
    const next = lang === "zh-Hant" ? "zh-Hant" : "en";
    try {
      localStorage.setItem(LANG_KEY, next);
    } catch (e) {
      /* ignore quota or private mode */
    }
    applyI18n(next);
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("lang", next === "zh-Hant" ? "zh" : "en");
      window.history.replaceState({}, "", url);
    } catch (e) {
      /* ignore */
    }
  }

  function setupLanguageMenu() {
    applyI18n(currentLang());

    const toggle = document.getElementById("lang-toggle");
    const popup = document.getElementById("lang-popup");
    if (!toggle || !popup) return;

    function isOpen() {
      return !popup.hasAttribute("hidden");
    }

    function openMenu() {
      popup.removeAttribute("hidden");
      toggle.setAttribute("aria-expanded", "true");
    }

    function closeMenu() {
      popup.setAttribute("hidden", "");
      toggle.setAttribute("aria-expanded", "false");
    }

    toggle.addEventListener("click", (event) => {
      event.stopPropagation();
      if (isOpen()) closeMenu();
      else openMenu();
    });

    popup.querySelectorAll(".lang-option").forEach((btn) => {
      btn.addEventListener("click", (event) => {
        event.stopPropagation();
        setLang(btn.getAttribute("data-lang"));
        closeMenu();
        toggle.focus();
      });
    });

    document.addEventListener("click", (event) => {
      if (!isOpen()) return;
      if (popup.contains(event.target) || toggle.contains(event.target)) return;
      closeMenu();
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && isOpen()) {
        closeMenu();
        toggle.focus();
      }
    });
  }


  function setupCertDialog() {
    const certDialog = document.getElementById("cert-dialog");
    if (!certDialog) return;

    const stage = certDialog.querySelector(".cert-dialog-stage");
    const heading = document.getElementById("cert-dialog-title");
    const closeBtn = certDialog.querySelector("[data-close-cert]");
    let opener = null;

    function openCert(card, button) {
      opener = button;
      const sheet = card.querySelector(".cert-sheet");
      const title = card.querySelector("figcaption h3");
      if (stage) {
        stage.replaceChildren();
        if (sheet) stage.appendChild(sheet.cloneNode(true));
      }
      if (heading) {
        heading.replaceChildren();
        if (title) {
          title.querySelectorAll("[data-copy]").forEach((span) => {
            heading.appendChild(span.cloneNode(true));
          });
        }
      }
      if (typeof certDialog.showModal === "function") {
        certDialog.showModal();
      } else {
        certDialog.setAttribute("open", "");
      }
      if (closeBtn) closeBtn.focus();
    }

    function closeCert() {
      if (typeof certDialog.close === "function" && certDialog.open) {
        certDialog.close();
      } else {
        certDialog.removeAttribute("open");
        restoreFocus();
      }
    }

    function restoreFocus() {
      if (stage) stage.replaceChildren();
      if (heading) heading.replaceChildren();
      if (opener) opener.focus();
      opener = null;
    }

    certDialog.addEventListener("close", restoreFocus);
    if (closeBtn) closeBtn.addEventListener("click", closeCert);
    certDialog.addEventListener("click", (event) => {
      if (event.target === certDialog) closeCert();
    });

    document.querySelectorAll(".cert-open").forEach((button) => {
      button.addEventListener("click", () => {
        const card = button.closest(".cert-card");
        if (card) openCert(card, button);
      });
    });
  }

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const revealBlocks = document.querySelectorAll("[data-reveal]");

  if (reduceMotion || !("IntersectionObserver" in window)) {
    revealBlocks.forEach((el) => el.classList.add("is-visible"));
  } else {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          entry.target.classList.toggle("is-visible", entry.isIntersecting);
        }
      },
      { threshold: 0.16, rootMargin: "0px 0px -8% 0px" },
    );
    revealBlocks.forEach((el) => observer.observe(el));
  }


  function setupTopicNav() {
    const nav = document.querySelector(".topic-nav");
    if (!nav) return;

    const links = [...nav.querySelectorAll(".topic-link")];
    const sections = links
      .map((link) => {
        const id = link.getAttribute("href");
        return id ? document.querySelector(id) : null;
      })
      .filter(Boolean);
    if (!sections.length) return;

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let lock = false;
    let unlockTimer;

    function setCurrent(id) {
      links.forEach((link) => {
        const on = link.getAttribute("href") === `#${id}`;
        if (on) link.setAttribute("aria-current", "true");
        else link.removeAttribute("aria-current");
      });
    }

    function currentFromScroll() {
      const line = 96;
      let current = sections[0];
      for (const section of sections) {
        if (section.getBoundingClientRect().top <= line) current = section;
      }
      return current;
    }

    function updateFromScroll() {
      if (lock) return;
      const current = currentFromScroll();
      if (current && current.id) setCurrent(current.id);
    }

    links.forEach((link) => {
      link.addEventListener("click", (event) => {
        const target = document.querySelector(link.getAttribute("href"));
        if (!target) return;
        event.preventDefault();
        lock = true;
        window.clearTimeout(unlockTimer);
        setCurrent(target.id);
        target.scrollIntoView({
          behavior: reduceMotion ? "auto" : "smooth",
          block: "start",
        });
        try {
          history.replaceState(null, "", `#${target.id}`);
        } catch (e) {
          /* ignore */
        }
        const unlock = () => {
          lock = false;
          updateFromScroll();
        };
        if ("onscrollend" in window) {
          window.addEventListener("scrollend", unlock, { once: true });
        }
        unlockTimer = window.setTimeout(unlock, reduceMotion ? 50 : 700);
      });
    });

    window.addEventListener("scroll", updateFromScroll, { passive: true });
    updateFromScroll();
  }

  setupLanguageMenu();
  setupCertDialog();
  setupTopicNav();

  const dialog = document.getElementById("map-dialog");
  if (!dialog || typeof L === "undefined") return;

  const mapTitle = document.getElementById("map-title");
  const mapCaption = document.getElementById("map-caption");
  const mapNote = document.getElementById("map-note");
  const mapNode = document.getElementById("event-map");
  const closeBtn = dialog.querySelector("[data-close-map]");
  let map;
  let marker;

  const pinIcon = L.divIcon({
    className: "piano-pin",
    html: "<span></span>",
    iconSize: [18, 18],
    iconAnchor: [9, 16],
    popupAnchor: [0, -16],
  });

  function pick(button, base) {
    const en = currentLang() === "en";
    return button.getAttribute(en ? `data-${base}-en` : `data-${base}-zh`) || "";
  }

  function setView(lat, lng, label) {
    const here = [lat, lng];
    if (!map) {
      map = L.map(mapNode, {
        scrollWheelZoom: false,
        attributionControl: true,
      });
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        maxZoom: 19,
      }).addTo(map);
      marker = L.marker(here, { icon: pinIcon, title: label }).addTo(map);
    } else {
      marker.setLatLng(here);
      marker.options.title = label;
    }
    marker.bindPopup(label);
    map.setView(here, 17);
    map.invalidateSize();
    marker.openPopup();
  }

  function openMap(button) {
    const lat = Number(button.dataset.lat);
    const lng = Number(button.dataset.lng);
    const title = pick(button, "title");
    const venue = pick(button, "venue");
    const pin = pick(button, "pin");
    const caption = pick(button, "caption");
    const sample = button.dataset.sample === "true";
    const en = currentLang() === "en";

    mapTitle.textContent = `${title} · ${venue}`;
    mapCaption.textContent = caption;
    mapNote.textContent = sample
      ? en
        ? "This pin is for demonstration only. The venue name or studio address is also a concept sample."
        : "此標針位置為示範用途，場地名稱或工作室地址同屬概念樣本。"
      : en
        ? "The map marks the venue's public location."
        : "地圖標示該場地的公開位置。";

    if (typeof dialog.showModal === "function") {
      dialog.showModal();
    } else {
      dialog.setAttribute("open", "");
    }

    requestAnimationFrame(() => {
      setView(lat, lng, pin);
      requestAnimationFrame(() => {
        if (map) map.invalidateSize();
      });
    });
  }

  function closeMap() {
    if (typeof dialog.close === "function" && dialog.open) {
      dialog.close();
    } else {
      dialog.removeAttribute("open");
    }
  }

  document.querySelectorAll(".addr-btn").forEach((button) => {
    button.addEventListener("click", () => openMap(button));
  });

  closeBtn.addEventListener("click", closeMap);
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) closeMap();
  });
})();
