(() => {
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
    const title = button.dataset.title;
    const venue = button.dataset.venue;
    const pin = button.dataset.pin;
    const caption = button.dataset.caption;
    const sample = button.dataset.sample === "true";

    mapTitle.textContent = `${title} · ${venue}`;
    mapCaption.textContent = caption;
    mapNote.textContent = sample
      ? "此標針位置為示範用途，場地名稱或工作室地址同屬概念樣本。"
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
