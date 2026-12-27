/* Taredial client-side controller: scale dial, custom listbox, scaler, persistence, share links & print card */
(function () {
  "use strict";

  const E = window.TaredialEngine;
  if (!E) return;

  const STORAGE_KEY = "taredial:v1";

  // Register offline service worker
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    });
  }

  // Mobile nav toggle
  const menuToggle = document.getElementById("menu-toggle");
  const mobileNav = document.getElementById("mobile-nav");
  if (menuToggle && mobileNav) {
    menuToggle.addEventListener("click", () => {
      const open = mobileNav.classList.toggle("is-open");
      menuToggle.setAttribute("aria-expanded", String(open));
    });
    document.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape" && mobileNav.classList.contains("is-open")) {
        mobileNav.classList.remove("is-open");
        menuToggle.setAttribute("aria-expanded", "false");
        menuToggle.focus();
      }
    });
  }

  // Storage helpers (sample load NEVER calls saveStore)
  function readStore() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : null;
    } catch {
      return null;
    }
  }

  function writeStore(patch) {
    try {
      const cur = readStore() || { v: 1, savedRecipes: [] };
      const next = { ...cur, ...patch, v: 1 };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      return next;
    } catch {
      return null;
    }
  }

  // Base64url helpers for compact #s= / #r= share links
  function encodeShare(obj) {
    const json = JSON.stringify(obj);
    const bytes = new TextEncoder().encode(json);
    let bin = "";
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function decodeShare(str) {
    if (!str || typeof str !== "string" || !/^[A-Za-z0-9_-]+$/.test(str)) return null;
    try {
      let b64 = str.replace(/-/g, "+").replace(/_/g, "/");
      while (b64.length % 4) b64 += "=";
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const json = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      const data = JSON.parse(json);
      if (!data || typeof data !== "object" || data.v !== 1) return null;
      return data;
    } catch {
      return null;
    }
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
    }
    return fallbackCopy(text);
  }

  function fallbackCopy(text) {
    return new Promise((resolve) => {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.className = "sr-only";
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); } catch {}
      document.body.removeChild(ta);
      resolve();
    });
  }

  function showNotice(text, type, actionLabel, onAction) {
    const bar = document.getElementById("notice-bar");
    if (!bar) return;
    bar.innerHTML = "";
    bar.className = "notice-bar is-visible" + (type ? " is-" + type : "");
    const span = document.createElement("span");
    span.textContent = text;
    bar.appendChild(span);
    if (actionLabel && typeof onAction === "function") {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "util-link";
      btn.textContent = actionLabel;
      btn.addEventListener("click", () => {
        bar.className = "notice-bar";
        onAction();
      });
      bar.appendChild(btn);
    }
  }

  function hideNotice() {
    const bar = document.getElementById("notice-bar");
    if (bar) bar.className = "notice-bar";
  }

  function setStatus(msg) {
    const el = document.getElementById("status-msg");
    if (el) el.textContent = msg;
  }

  // Reusable custom accessible ingredient listbox (zero native <select>)
  function initIngredientListbox(config) {
    const btn = document.getElementById(config.btnId);
    const popup = document.getElementById(config.popupId);
    const search = document.getElementById(config.searchId);
    const list = document.getElementById(config.listId);
    if (!btn || !popup || !search || !list) return null;

    let currentId = config.initialId || "ap-flour";
    let filtered = E.INGREDIENTS.slice();
    let activeIdx = 0;

    function updateButton() {
      const ing = E.getIngredient(currentId);
      const swatch = btn.querySelector(".listbox-swatch");
      const label = btn.querySelector(".listbox-label");
      if (swatch) swatch.style.backgroundColor = ing.fillColor;
      if (label) label.textContent = ing.name;
    }

    function renderOptions() {
      const q = search.value.trim().toLowerCase();
      filtered = E.INGREDIENTS.filter((ing) => {
        if (!q) return true;
        return ing.name.toLowerCase().includes(q) || ing.aliases.some((a) => a.includes(q));
      });
      if (activeIdx >= filtered.length) activeIdx = Math.max(0, filtered.length - 1);
      list.innerHTML = "";
      if (!filtered.length) {
        const li = document.createElement("li");
        li.className = "listbox-option";
        li.textContent = "No matching ingredient";
        list.appendChild(li);
        return;
      }
      filtered.forEach((ing, idx) => {
        const li = document.createElement("li");
        li.className = "listbox-option" + (idx === activeIdx ? " is-active" : "");
        li.setAttribute("role", "option");
        li.id = config.listId + "-opt-" + ing.id;
        li.setAttribute("aria-selected", String(ing.id === currentId));

        const left = document.createElement("span");
        left.className = "listbox-btn-text";
        const sw = document.createElement("span");
        sw.className = "listbox-swatch";
        sw.style.backgroundColor = ing.fillColor;
        const nm = document.createElement("span");
        nm.textContent = ing.name;
        left.appendChild(sw);
        left.appendChild(nm);

        const wt = document.createElement("span");
        wt.className = "opt-wt";
        wt.textContent = ing.ka + "\u00a0g US";

        li.appendChild(left);
        li.appendChild(wt);

        li.addEventListener("click", () => {
          select(ing.id);
          close(true);
        });
        list.appendChild(li);
      });
    }

    function select(id) {
      currentId = id;
      updateButton();
      if (typeof config.onChange === "function") config.onChange(id);
    }

    function open() {
      popup.classList.add("is-open");
      btn.setAttribute("aria-expanded", "true");
      search.value = "";
      activeIdx = Math.max(0, E.INGREDIENTS.findIndex((i) => i.id === currentId));
      renderOptions();
      search.focus();
    }

    function close(refocus) {
      popup.classList.remove("is-open");
      btn.setAttribute("aria-expanded", "false");
      if (refocus) btn.focus();
    }

    btn.addEventListener("click", () => {
      if (popup.classList.contains("is-open")) close(false);
      else open();
    });

    btn.addEventListener("keydown", (ev) => {
      if (ev.key === "ArrowDown" || ev.key === "Enter" || ev.key === " ") {
        ev.preventDefault();
        open();
      }
    });

    search.addEventListener("input", () => {
      activeIdx = 0;
      renderOptions();
    });

    search.addEventListener("keydown", (ev) => {
      if (ev.key === "ArrowDown") {
        ev.preventDefault();
        if (filtered.length) {
          activeIdx = (activeIdx + 1) % filtered.length;
          renderOptions();
          const el = list.children[activeIdx];
          if (el) el.scrollIntoView({ block: "nearest" });
        }
      } else if (ev.key === "ArrowUp") {
        ev.preventDefault();
        if (filtered.length) {
          activeIdx = (activeIdx - 1 + filtered.length) % filtered.length;
          renderOptions();
          const el = list.children[activeIdx];
          if (el) el.scrollIntoView({ block: "nearest" });
        }
      } else if (ev.key === "Enter") {
        ev.preventDefault();
        if (filtered[activeIdx]) {
          select(filtered[activeIdx].id);
          close(true);
        }
      } else if (ev.key === "Escape") {
        ev.preventDefault();
        close(true);
      }
    });

    document.addEventListener("click", (ev) => {
      if (popup.classList.contains("is-open") && !popup.contains(ev.target) && !btn.contains(ev.target)) {
        close(false);
      }
    });

    updateButton();
    return {
      setValue(id) {
        currentId = id;
        updateButton();
      },
      getValue() {
        return currentId;
      }
    };
  }

  // Saved recipes panel (shared across converter and scaler)
  let lastDeleted = null;
  function renderSavedPanel(onOpenItem) {
    const listEl = document.getElementById("saved-list");
    const emptyEl = document.getElementById("saved-empty");
    const undoBtn = document.getElementById("saved-undo");
    if (!listEl || !emptyEl) return;

    const store = readStore();
    const items = (store && Array.isArray(store.savedRecipes)) ? store.savedRecipes : [];
    listEl.innerHTML = "";
    emptyEl.hidden = items.length > 0;
    if (undoBtn) undoBtn.hidden = !lastDeleted;

    items.forEach((item) => {
      const li = document.createElement("li");
      li.className = "saved-item";

      const info = document.createElement("div");
      info.className = "saved-item-info";
      const title = document.createElement("span");
      title.className = "saved-item-title";
      title.textContent = item.title;
      const meta = document.createElement("span");
      meta.className = "saved-item-meta";
      meta.textContent = item.summary;
      info.appendChild(title);
      info.appendChild(meta);

      const actions = document.createElement("div");
      actions.className = "saved-item-actions";

      const openBtn = document.createElement("button");
      openBtn.type = "button";
      openBtn.className = "util-link";
      openBtn.textContent = "Open";
      openBtn.addEventListener("click", () => onOpenItem(item));

      const renameBtn = document.createElement("button");
      renameBtn.type = "button";
      renameBtn.className = "util-link";
      renameBtn.textContent = "Rename";
      renameBtn.addEventListener("click", () => {
        const nextName = window.prompt("Rename saved entry:", item.title);
        if (nextName && nextName.trim()) {
          const cur = readStore();
          const list = (cur && cur.savedRecipes) || [];
          const updated = list.map((x) => x.id === item.id ? { ...x, title: nextName.trim() } : x);
          writeStore({ savedRecipes: updated });
          renderSavedPanel(onOpenItem);
          setStatus("Renamed saved entry.");
        }
      });

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "util-link";
      delBtn.textContent = "Delete";
      delBtn.addEventListener("click", () => {
        const cur = readStore();
        const list = (cur && cur.savedRecipes) || [];
        lastDeleted = item;
        writeStore({ savedRecipes: list.filter((x) => x.id !== item.id) });
        renderSavedPanel(onOpenItem);
        setStatus("Deleted \u201c" + item.title + "\u201d. Use Undo to restore.");
      });

      actions.appendChild(openBtn);
      actions.appendChild(renameBtn);
      actions.appendChild(delBtn);

      li.appendChild(info);
      li.appendChild(actions);
      listEl.appendChild(li);
    });
  }

  const undoBtnGlobal = document.getElementById("saved-undo");
  if (undoBtnGlobal) {
    undoBtnGlobal.addEventListener("click", () => {
      if (!lastDeleted) return;
      const cur = readStore();
      const list = (cur && cur.savedRecipes) || [];
      writeStore({ savedRecipes: [lastDeleted, ...list] });
      const restoredName = lastDeleted.title;
      lastDeleted = null;
      window.dispatchEvent(new CustomEvent("taredial:refresh-saved"));
      setStatus("Restored \u201c" + restoredName + "\u201d.");
    });
  }

  // =========================================================================
  // MODE 1: CONVERTER PAGES (12 pages: / + 10 ingredient pages + /grams-to-cups)
  // =========================================================================
  const converterRoot = document.getElementById("taredial-converter");
  if (converterRoot) {
    const sample = {
      ingredientId: converterRoot.dataset.ingredient || "ap-flour",
      amount: Number(converterRoot.dataset.amount) || 2,
      unit: converterRoot.dataset.unit || "cup",
      systemId: converterRoot.dataset.system || "us",
      methodId: converterRoot.dataset.method || "default",
      lockSystem: converterRoot.dataset.lockSystem === "true",
      isReverse: converterRoot.dataset.reverse === "true",
      pagePath: converterRoot.dataset.page || "/"
    };

    const state = {
      ingredientId: sample.ingredientId,
      amount: sample.amount,
      amountText: String(converterRoot.dataset.amountText || sample.amount),
      unit: sample.unit,
      systemId: sample.systemId,
      methodId: E.resolveMethod(sample.ingredientId, sample.systemId, sample.methodId),
      isSample: true,
      fromShare: false
    };

    const els = {
      amountInput: document.getElementById("amount-input"),
      amountError: document.getElementById("amount-error"),
      stepMinus: document.getElementById("step-minus"),
      stepPlus: document.getElementById("step-plus"),
      chips: Array.from(document.querySelectorAll("[data-chip-amount]")),
      unitKeys: Array.from(document.querySelectorAll("[data-unit-key]")),
      sysKeys: Array.from(document.querySelectorAll("[data-sys-key]")),
      variantKeys: Array.from(document.querySelectorAll("[data-variant-ing]")),
      methodGroup: document.getElementById("method-group"),
      methodKeysWrap: document.getElementById("method-keys"),
      sourceLine: document.getElementById("source-line"),
      sampleTag: document.getElementById("sample-tag"),
      tareBtn: document.getElementById("tare-btn"),
      bowlFill: document.getElementById("bowl-fill"),
      dialNeedle: document.getElementById("dial-needle-group"),
      dialRangeLabel: document.getElementById("dial-range-label"),
      dialTickLabels: [
        document.getElementById("dial-t0"),
        document.getElementById("dial-t1"),
        document.getElementById("dial-t2"),
        document.getElementById("dial-t3"),
        document.getElementById("dial-t4")
      ],
      readoutGrams: document.getElementById("readout-grams"),
      readoutOz: document.getElementById("readout-oz"),
      readoutContext: document.getElementById("readout-context"),
      compareStrip: document.getElementById("compare-strip"),
      primaryCta: document.getElementById("primary-cta"),
      scaleRecipeLink: document.getElementById("scale-recipe-link"),
      printCardBtn: document.getElementById("print-card-btn"),
      saveBtn: document.getElementById("save-btn"),
      shareBtn: document.getElementById("share-btn"),
      resetBtn: document.getElementById("reset-btn"),
      printCard: document.getElementById("print-card")
    };

    const listbox = initIngredientListbox({
      btnId: "ing-btn",
      popupId: "ing-popup",
      searchId: "ing-search",
      listId: "ing-options",
      initialId: state.ingredientId,
      onChange(id) {
        state.ingredientId = id;
        state.methodId = E.resolveMethod(id, state.systemId, state.methodId);
        markUserEdited();
        render();
      }
    });

    function markUserEdited() {
      state.isSample = false;
      state.fromShare = false;
      persistConverter();
    }

    function persistConverter() {
      if (state.isSample || state.fromShare) return;
      writeStore({
        preferredSystem: state.systemId,
        lastConversion: {
          ingredientId: state.ingredientId,
          amount: state.amount,
          amountText: state.amountText,
          unit: state.unit,
          systemId: state.systemId,
          methodId: state.methodId
        }
      });
    }

    function resetToSample() {
      state.ingredientId = sample.ingredientId;
      state.amount = sample.amount;
      state.amountText = String(converterRoot.dataset.amountText || sample.amount);
      state.unit = sample.unit;
      state.systemId = sample.systemId;
      state.methodId = E.resolveMethod(sample.ingredientId, sample.systemId, sample.methodId);
      state.isSample = true;
      state.fromShare = false;
      if (listbox) listbox.setValue(state.ingredientId);
      if (els.amountInput) {
        els.amountInput.value = state.amountText;
        els.amountInput.classList.remove("is-error");
      }
      if (els.amountError) {
        els.amountError.textContent = "";
        els.amountError.classList.remove("is-visible");
      }
      hideNotice();
      if (window.location.hash) {
        history.replaceState(null, "", window.location.pathname);
      }
      render();
      setStatus("Reset to sample.");
    }

    function renderMethodKeys() {
      if (!els.methodGroup || !els.methodKeysWrap) return;
      const methods = E.getAvailableMethods(state.ingredientId, state.systemId);
      state.methodId = E.resolveMethod(state.ingredientId, state.systemId, state.methodId);
      if (methods.length <= 1) {
        els.methodGroup.hidden = true;
        els.methodKeysWrap.innerHTML = "";
        return;
      }
      els.methodGroup.hidden = false;
      els.methodKeysWrap.innerHTML = "";
      methods.forEach((m) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "seg-key";
        b.textContent = m.label;
        b.setAttribute("aria-pressed", String(m.id === state.methodId));
        b.addEventListener("click", () => {
          state.methodId = m.id;
          markUserEdited();
          render();
        });
        els.methodKeysWrap.appendChild(b);
      });
    }

    function renderDial(grams, ing) {
      const range = E.getDialRange(grams);
      const clamped = Math.max(0, Math.min(grams, range));
      const angle = -125 + (clamped / range) * 250;
      if (els.dialNeedle) {
        els.dialNeedle.style.transform = "rotate(" + angle.toFixed(1) + "deg)";
      }
      if (els.dialRangeLabel) {
        els.dialRangeLabel.textContent = "0\u2013" + range + "\u00a0g";
      }
      const step = range / 4;
      els.dialTickLabels.forEach((el, idx) => {
        if (el) el.textContent = String(Math.round(step * idx));
      });
      if (els.bowlFill) {
        els.bowlFill.setAttribute("fill", ing.fillColor);
      }
    }

    function getCompareSystems() {
      if (state.systemId === "uk") return ["us", "uk", "au"];
      return ["us", "legal", "au"];
    }

    function render() {
      const ing = E.getIngredient(state.ingredientId);
      const sys = E.getSystem(state.systemId);
      renderMethodKeys();

      // Update pressed states
      els.unitKeys.forEach((b) => {
        b.setAttribute("aria-pressed", String(b.dataset.unitKey === state.unit));
      });
      els.sysKeys.forEach((b) => {
        b.setAttribute("aria-pressed", String(b.dataset.sysKey === state.systemId));
      });
      els.variantKeys.forEach((b) => {
        b.setAttribute("aria-pressed", String(b.dataset.variantIng === state.ingredientId));
      });
      els.chips.forEach((b) => {
        const v = Number(b.dataset.chipAmount);
        b.setAttribute("aria-pressed", String(Math.abs(v - state.amount) < 0.001));
      });

      const isReverseView = state.unit === "g";
      let result;
      if (isReverseView) {
        result = E.convertGramsToCups(state.amount, state.ingredientId, state.systemId, state.methodId);
        if (els.readoutGrams) els.readoutGrams.textContent = result.cupsDisplay;
        if (els.readoutOz) els.readoutOz.textContent = E.formatGrams(result.grams) + "\u00a0g \u00b7 " + E.formatOunces(result.grams) + "\u00a0oz";
        if (els.readoutContext) {
          els.readoutContext.textContent = ing.shortName + " \u2014 " + sys.name;
        }
      } else {
        result = E.convertToGrams(state.amount, state.unit, state.ingredientId, state.systemId, state.methodId);
        if (els.readoutGrams) els.readoutGrams.textContent = E.formatGrams(result.grams) + "\u00a0g";
        if (els.readoutOz) els.readoutOz.textContent = E.formatOunces(result.grams) + "\u00a0oz";
        const unitLabel = state.unit === "cup" ? E.cupWord(state.amount)
          : state.unit === "stick" ? (state.amount > 1 ? "US sticks" : "US stick")
          : state.unit;
        if (els.readoutContext) {
          els.readoutContext.textContent = E.formatAmountClean(state.amount) + "\u00a0" + unitLabel + " " + ing.shortName.toLowerCase() + " \u2014 " + sys.name;
        }
      }

      renderDial(result.grams, ing);

      // Comparison strip (3 cells on scale face)
      if (els.compareStrip) {
        els.compareStrip.innerHTML = "";
        getCompareSystems().forEach((sId) => {
          const sObj = E.getSystem(sId);
          const cell = document.createElement("div");
          const isSel = sId === state.systemId;
          cell.className = "compare-cell" + (isSel ? " is-selected" : "");

          const sysSpan = document.createElement("span");
          sysSpan.className = "compare-sys";
          sysSpan.textContent = sObj.shortLabel;

          const valSpan = document.createElement("span");
          valSpan.className = "compare-val";

          const cRes = isReverseView
            ? E.convertGramsToCups(state.amount, state.ingredientId, sId, state.methodId)
            : E.convertToGrams(state.amount, state.unit, state.ingredientId, sId, state.methodId);

          valSpan.textContent = isReverseView
            ? Number(cRes.cups.toFixed(2)) + "\u00a0" + E.cupWord(cRes.cups)
            : E.formatGrams(cRes.grams) + "\u00a0g";

          cell.appendChild(sysSpan);
          cell.appendChild(valSpan);

          const packedCompare = state.methodId === "packed" && (state.ingredientId === "ap-flour" || state.ingredientId === "bread-flour");
          const methodNote = packedCompare
            ? ((sId === "us" || sId === "legal") ? "packed" : "fluffed")
            : "";

          if (isSel || cRes.estimated || methodNote) {
            const meta = document.createElement("span");
            meta.className = "compare-meta" + (cRes.estimated && !isSel ? " compare-est" : "");
            const bits = [];
            if (isSel) bits.push("Selected");
            if (methodNote) bits.push(methodNote);
            if (cRes.estimated) bits.push("est.");
            else if (packedCompare && sId === "legal" && methodNote === "packed") bits.push("derived");
            meta.textContent = bits.join(" \u00b7 ");
            cell.appendChild(meta);
          }

          els.compareStrip.appendChild(cell);
        });
      }

      // Source line
      if (els.sourceLine) {
        els.sourceLine.textContent = "Source: " + result.sourceLabel + ".";
        els.sourceLine.className = "source-line" + (result.estimated ? " is-warn" : "");
      }

      // Sample tag & primary CTA wording
      if (els.sampleTag) {
        els.sampleTag.classList.toggle("is-hidden", !state.isSample);
      }
      if (els.primaryCta) {
        els.primaryCta.textContent = state.isSample ? "Copy sample weights" : "Copy weights";
      }

      // Carry current ingredient to /recipe-scaler
      if (els.scaleRecipeLink) {
        const carry = encodeShare({
          v: 1,
          title: ing.shortName + " recipe",
          sys: state.systemId,
          factor: 1,
          rows: [{ amount: state.amount, unit: state.unit, ingredientId: state.ingredientId, method: state.methodId, name: ing.shortName }]
        });
        els.scaleRecipeLink.href = "/recipe-scaler#r=" + carry;
      }

      // Populate print-only card
      if (els.printCard) {
        const usRes = E.convertToGrams(state.unit === "g" ? result.cups : state.amount, state.unit === "g" ? "cup" : state.unit, state.ingredientId, "us", state.methodId);
        const legRes = E.convertToGrams(state.unit === "g" ? result.cups : state.amount, state.unit === "g" ? "cup" : state.unit, state.ingredientId, "legal", state.methodId);
        const auRes = E.convertToGrams(state.unit === "g" ? result.cups : state.amount, state.unit === "g" ? "cup" : state.unit, state.ingredientId, "au", state.methodId);
        els.printCard.innerHTML =
          '<div class="print-card-head"><h1>' + ing.name + '</h1><span>' + sys.name + '</span></div>' +
          '<p class="print-card-meta">Conversion: ' + (els.readoutContext ? els.readoutContext.textContent : "") + '</p>' +
          '<table><thead><tr><th>Cup system</th><th>Grams</th><th>Ounces</th><th>Note</th></tr></thead><tbody>' +
          '<tr><td>US customary (236.6\u00a0ml)</td><td>' + E.formatGrams(usRes.grams) + '\u00a0g</td><td>' + E.formatOunces(usRes.grams) + '\u00a0oz</td><td>' + usRes.sourceLabel + '</td></tr>' +
          '<tr><td>US legal (240\u00a0ml)</td><td>' + E.formatGrams(legRes.grams) + '\u00a0g</td><td>' + E.formatOunces(legRes.grams) + '\u00a0oz</td><td>' + legRes.sourceLabel + '</td></tr>' +
          '<tr><td>Australian (250\u00a0ml)</td><td>' + E.formatGrams(auRes.grams) + '\u00a0g</td><td>' + E.formatOunces(auRes.grams) + '\u00a0oz</td><td>' + auRes.sourceLabel + '</td></tr>' +
          '</tbody></table>' +
          '<div class="print-card-foot"><span>Sources: King Arthur Baking, USDA FoodData Central, Australian Women\u2019s Weekly</span><span>taredial.vercel.app</span></div>';
      }
    }

    // Event bindings
    if (els.amountInput) {
      els.amountInput.addEventListener("input", () => {
        const raw = els.amountInput.value;
        state.amountText = raw;
        const parsed = E.parseAmount(raw);
        if (parsed === null) {
          els.amountInput.classList.add("is-error");
          if (els.amountError) {
            els.amountError.textContent = "Enter a positive number or fraction like 2, 0.5, or 1/2.";
            els.amountError.classList.add("is-visible");
          }
          return;
        }
        els.amountInput.classList.remove("is-error");
        if (els.amountError) {
          els.amountError.textContent = "";
          els.amountError.classList.remove("is-visible");
        }
        state.amount = parsed;
        markUserEdited();
        render();
      });
    }

    function stepAmount(delta) {
      const step = state.unit === "g" ? 10 : 0.25;
      const next = Math.max(step, Number((state.amount + delta * step).toFixed(4)));
      state.amount = next;
      state.amountText = String(next);
      if (els.amountInput) {
        els.amountInput.value = state.amountText;
        els.amountInput.classList.remove("is-error");
      }
      if (els.amountError) {
        els.amountError.textContent = "";
        els.amountError.classList.remove("is-visible");
      }
      markUserEdited();
      render();
    }

    if (els.stepMinus) els.stepMinus.addEventListener("click", () => stepAmount(-1));
    if (els.stepPlus) els.stepPlus.addEventListener("click", () => stepAmount(1));

    els.chips.forEach((b) => {
      b.addEventListener("click", () => {
        state.amount = Number(b.dataset.chipAmount);
        state.amountText = b.dataset.chipLabel || String(state.amount);
        if (els.amountInput) {
          els.amountInput.value = state.amountText;
          els.amountInput.classList.remove("is-error");
        }
        if (els.amountError) els.amountError.classList.remove("is-visible");
        markUserEdited();
        render();
      });
    });

    els.unitKeys.forEach((b) => {
      b.addEventListener("click", () => {
        state.unit = b.dataset.unitKey;
        markUserEdited();
        render();
      });
    });

    els.sysKeys.forEach((b) => {
      b.addEventListener("click", () => {
        state.systemId = b.dataset.sysKey;
        state.methodId = E.resolveMethod(state.ingredientId, state.systemId, state.methodId);
        markUserEdited();
        render();
      });
    });

    els.variantKeys.forEach((b) => {
      b.addEventListener("click", () => {
        state.ingredientId = b.dataset.variantIng;
        state.methodId = E.resolveMethod(state.ingredientId, state.systemId, state.methodId);
        if (listbox) listbox.setValue(state.ingredientId);
        markUserEdited();
        render();
      });
    });

    if (els.tareBtn) els.tareBtn.addEventListener("click", resetToSample);
    if (els.resetBtn) els.resetBtn.addEventListener("click", resetToSample);

    if (els.primaryCta) {
      els.primaryCta.addEventListener("click", () => {
        const ing = E.getIngredient(state.ingredientId);
        const sys = E.getSystem(state.systemId);
        const res = state.unit === "g"
          ? E.convertGramsToCups(state.amount, state.ingredientId, state.systemId, state.methodId)
          : E.convertToGrams(state.amount, state.unit, state.ingredientId, state.systemId, state.methodId);
        const line = state.unit === "g"
          ? E.formatGrams(res.grams) + " g " + ing.shortName + " = " + res.cupsDisplay + " (" + sys.name + ")"
          : E.formatAmountClean(state.amount) + " " + (state.unit === "cup" || state.unit === "stick" ? E.formatUnitAmount(state.amount, state.unit) : state.unit) + " " + ing.shortName + " = " + E.formatGrams(res.grams) + " g (" + E.formatOunces(res.grams) + " oz) — " + sys.name;
        const text = line + "\nSource: " + res.sourceLabel + "\nhttps://taredial.vercel.app";
        copyText(text).then(() => setStatus("Copied weights to clipboard."));
      });
    }

    if (els.printCardBtn) {
      els.printCardBtn.addEventListener("click", () => window.print());
    }

    if (els.shareBtn) {
      els.shareBtn.addEventListener("click", () => {
        const code = encodeShare({
          v: 1,
          i: state.ingredientId,
          a: state.amount,
          u: state.unit,
          sys: state.systemId,
          m: state.methodId
        });
        const url = window.location.origin + window.location.pathname + "#s=" + code;
        copyText(url).then(() => setStatus("Share link copied."));
      });
    }

    if (els.saveBtn) {
      els.saveBtn.addEventListener("click", () => {
        const ing = E.getIngredient(state.ingredientId);
        const sys = E.getSystem(state.systemId);
        const res = E.convertToGrams(state.amount, state.unit, state.ingredientId, state.systemId, state.methodId);
        const cur = readStore();
        const list = (cur && cur.savedRecipes) || [];
        const entry = {
          id: "c-" + Date.now(),
          kind: "conversion",
          title: E.formatAmountClean(state.amount) + " " + state.unit + " " + ing.shortName,
          summary: E.formatGrams(res.grams) + " g (" + sys.shortLabel + ")",
          data: {
            ingredientId: state.ingredientId,
            amount: state.amount,
            amountText: state.amountText,
            unit: state.unit,
            systemId: state.systemId,
            methodId: state.methodId
          }
        };
        writeStore({ savedRecipes: [entry, ...list].slice(0, 25), preferredSystem: state.systemId });
        renderSavedPanel(openSavedEntry);
        setStatus("Saved to your browser.");
      });
    }

    function openSavedEntry(item) {
      if (item.kind === "recipe") {
        window.location.href = "/recipe-scaler#r=" + encodeShare({ v: 1, ...item.data });
        return;
      }
      if (item.data) {
        state.ingredientId = item.data.ingredientId;
        state.amount = item.data.amount;
        state.amountText = item.data.amountText || String(item.data.amount);
        state.unit = item.data.unit;
        state.systemId = item.data.systemId;
        state.methodId = item.data.methodId;
        state.isSample = false;
        state.fromShare = false;
        if (listbox) listbox.setValue(state.ingredientId);
        if (els.amountInput) els.amountInput.value = state.amountText;
        render();
        setStatus("Loaded \u201c" + item.title + "\u201d.");
      }
    }

    window.addEventListener("taredial:refresh-saved", () => renderSavedPanel(openSavedEntry));

    function applyConverterHash() {
      const rawHash = window.location.hash || "";
      if (!rawHash.startsWith("#s=") && !rawHash.startsWith("#r=")) return false;
      const payload = rawHash.startsWith("#s=") ? decodeShare(rawHash.slice(3)) : null;
      if (payload && payload.i && typeof payload.a === "number" && payload.a > 0) {
        state.ingredientId = E.getIngredient(payload.i).id;
        state.amount = payload.a;
        state.amountText = String(payload.a);
        state.unit = payload.u || "cup";
        state.systemId = E.getSystem(payload.sys).id;
        state.methodId = E.resolveMethod(state.ingredientId, state.systemId, payload.m);
        state.isSample = false;
        state.fromShare = true;
        if (listbox) listbox.setValue(state.ingredientId);
        if (els.amountInput) els.amountInput.value = state.amountText;
        showNotice("Opened a shared conversion. Your saved recipes were left as they were.", "ok", "Reset to sample", resetToSample);
      } else {
        showNotice("This link could not be read. Your saved recipes were left as they were.", "error");
      }
      return true;
    }

    window.addEventListener("hashchange", () => {
      if (applyConverterHash()) render();
    });

    // Check share hash OR restore saved localStorage (sample load writes NOTHING)
    if (applyConverterHash()) {
      // handled by hash
    } else {
      const store = readStore();
      if (store) {
        if (!sample.lockSystem && store.preferredSystem && E.SYSTEMS[store.preferredSystem]) {
          state.systemId = store.preferredSystem;
        }
        if (sample.pagePath === "/" && store.lastConversion) {
          const lc = store.lastConversion;
          state.ingredientId = E.getIngredient(lc.ingredientId).id;
          state.amount = lc.amount;
          state.amountText = lc.amountText || String(lc.amount);
          state.unit = lc.unit || "cup";
          state.systemId = E.getSystem(lc.systemId || state.systemId).id;
          state.methodId = E.resolveMethod(state.ingredientId, state.systemId, lc.methodId);
          state.isSample = false;
          if (listbox) listbox.setValue(state.ingredientId);
          if (els.amountInput) els.amountInput.value = state.amountText;
          showNotice("Restored your last conversion.", "", "Reset to sample", resetToSample);
        }
      }
    }

    render();
    renderSavedPanel(openSavedEntry);
  }

  // =========================================================================
  // MODE 2: WHOLE-RECIPE SCALER (/recipe-scaler)
  // =========================================================================
  const scalerRoot = document.getElementById("taredial-scaler");
  if (scalerRoot) {
    const SAMPLE_TEXT = [
      "2 cups all-purpose flour",
      "1 cup granulated sugar",
      "1/2 cup butter",
      "1 cup milk",
      "2 tsp baking powder",
      "1/2 tsp salt"
    ].join("\n");

    const state = {
      title: "Plain vanilla cake (Sample)",
      systemId: "us",
      factor: 1,
      rows: E.SAMPLE_RECIPE_ROWS.map((r) => ({ ...r })),
      targetRowIdx: 0,
      targetGrams: "",
      origServings: 8,
      targetServings: 8,
      pageSize: (/en-(GB|AU|NZ|IE)/i.test(navigator.language || "") ? "a4" : "letter"),
      isSample: true,
      fromShare: false
    };

    const els = {
      titleInput: document.getElementById("recipe-title"),
      pasteInput: document.getElementById("recipe-paste"),
      sampleTag: document.getElementById("scaler-sample-tag"),
      factorBadge: document.getElementById("factor-badge"),
      factorInput: document.getElementById("factor-input"),
      factorChips: Array.from(document.querySelectorAll("[data-factor-chip]")),
      sysKeys: Array.from(document.querySelectorAll("[data-scaler-sys]")),
      targetRowKeys: document.getElementById("target-row-keys"),
      targetGramsInput: document.getElementById("target-grams-input"),
      origServingsInput: document.getElementById("orig-servings"),
      targetServingsInput: document.getElementById("target-servings"),
      addAmountInput: document.getElementById("add-amount"),
      addUnitKeys: Array.from(document.querySelectorAll("[data-add-unit]")),
      addRowBtn: document.getElementById("add-row-btn"),
      tbody: document.getElementById("scaler-tbody"),
      primaryCta: document.getElementById("primary-cta"),
      printBtn: document.getElementById("print-card-btn"),
      shareBtn: document.getElementById("share-btn"),
      saveBtn: document.getElementById("save-btn"),
      resetBtn: document.getElementById("reset-btn"),
      pageSizeKeys: Array.from(document.querySelectorAll("[data-page-size]")),
      printCard: document.getElementById("print-card")
    };

    let addUnit = "cup";
    const addListbox = initIngredientListbox({
      btnId: "add-ing-btn",
      popupId: "add-ing-popup",
      searchId: "add-ing-search",
      listId: "add-ing-options",
      initialId: "ap-flour",
      onChange() {}
    });

    function markEdited() {
      state.isSample = false;
      state.fromShare = false;
      if (state.title === "Plain vanilla cake (Sample)") {
        state.title = "My recipe";
        if (els.titleInput) els.titleInput.value = state.title;
      }
      persistScaler();
    }

    function persistScaler() {
      if (state.isSample || state.fromShare) return;
      writeStore({
        preferredSystem: state.systemId,
        lastRecipe: {
          title: state.title,
          sys: state.systemId,
          factor: state.factor,
          rows: state.rows
        }
      });
    }

    function rowsToText(rows) {
      return rows.map((r) => {
        if (r.raw && r.notConverted) return r.raw;
        const amt = r.amount ? E.formatAmountClean(r.amount) : "";
        const u = r.unit ? " " + (r.unit === "cup" ? E.cupWord(r.amount) : r.unit) : "";
        return (amt + u + " " + (r.name || "")).trim();
      }).join("\n");
    }

    function resetScaler() {
      state.title = "Plain vanilla cake (Sample)";
      state.systemId = "us";
      state.factor = 1;
      state.rows = E.SAMPLE_RECIPE_ROWS.map((r) => ({ ...r }));
      state.targetRowIdx = 0;
      state.targetGrams = "";
      state.origServings = 8;
      state.targetServings = 8;
      state.isSample = true;
      state.fromShare = false;
      if (els.titleInput) els.titleInput.value = state.title;
      if (els.pasteInput) els.pasteInput.value = SAMPLE_TEXT;
      if (els.factorInput) els.factorInput.value = "1";
      if (els.targetGramsInput) els.targetGramsInput.value = "";
      if (els.origServingsInput) els.origServingsInput.value = "8";
      if (els.targetServingsInput) els.targetServingsInput.value = "8";
      hideNotice();
      if (window.location.hash) history.replaceState(null, "", window.location.pathname);
      renderScaler();
      setStatus("Reset to sample recipe.");
    }

    function renderScaler() {
      const sys = E.getSystem(state.systemId);
      const evaluated = state.rows.map((r) => E.evaluateRecipeRow(r, state.factor, state.systemId));

      if (els.sampleTag) els.sampleTag.classList.toggle("is-hidden", !state.isSample);
      if (els.factorBadge) {
        els.factorBadge.textContent = "Scaled " + Number(state.factor.toFixed(2)) + "\u00d7";
      }
      if (els.primaryCta) {
        els.primaryCta.textContent = state.isSample ? "Copy sample recipe" : "Copy recipe";
      }

      els.sysKeys.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.scalerSys === state.systemId)));
      els.factorChips.forEach((b) => {
        const f = Number(b.dataset.factorChip);
        b.setAttribute("aria-pressed", String(Math.abs(f - state.factor) < 0.005));
      });
      els.pageSizeKeys.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.pageSize === state.pageSize)));
      els.addUnitKeys.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.addUnit === addUnit)));

      // Render target-weight row picker buttons (only weighed rows)
      if (els.targetRowKeys) {
        els.targetRowKeys.innerHTML = "";
        const weighedIndices = evaluated
          .map((ev, idx) => (ev.baseGrams && ev.baseGrams > 0 ? idx : -1))
          .filter((idx) => idx >= 0);
        if (weighedIndices.length && !weighedIndices.includes(state.targetRowIdx)) {
          state.targetRowIdx = weighedIndices[0];
        }
        weighedIndices.forEach((idx) => {
          const ev = evaluated[idx];
          const b = document.createElement("button");
          b.type = "button";
          b.className = "seg-key";
          b.setAttribute("aria-pressed", String(idx === state.targetRowIdx));
          b.textContent = ev.name + " (" + E.formatGrams(ev.baseGrams) + "\u00a0g)";
          b.addEventListener("click", () => {
            state.targetRowIdx = idx;
            const avail = E.parseAmount(els.targetGramsInput ? els.targetGramsInput.value : "");
            if (avail && ev.baseGrams) {
              const nextF = E.computeTargetWeightFactor(avail, ev.baseGrams);
              if (nextF) {
                state.factor = nextF;
                if (els.factorInput) els.factorInput.value = Number(nextF.toFixed(2)).toString();
                markEdited();
              }
            }
            renderScaler();
          });
          els.targetRowKeys.appendChild(b);
        });
      }

      // Render output table
      if (els.tbody) {
        els.tbody.innerHTML = "";
        evaluated.forEach((ev) => {
          const tr = document.createElement("tr");
          const tdName = document.createElement("td");
          tdName.textContent = ev.name;

          const tdOrig = document.createElement("td");
          tdOrig.textContent = ev.amount
            ? E.formatAmountClean(ev.amount) + (ev.unit ? "\u00a0" + (ev.unit === "cup" ? E.cupWord(ev.amount) : ev.unit) : "")
            : "\u2014";

          const tdScaled = document.createElement("td");
          tdScaled.textContent = ev.scaledAmount
            ? E.formatAmountClean(ev.scaledAmount) + (ev.unit ? "\u00a0" + (ev.unit === "cup" ? E.cupWord(ev.scaledAmount) : ev.unit) : "")
            : "\u2014";

          const tdGrams = document.createElement("td");
          tdGrams.textContent = ev.scaledGrams !== null
            ? E.formatGrams(ev.scaledGrams) + "\u00a0g"
            : (ev.keepInSpoons ? "Spoons" : "\u2014");

          const tdNote = document.createElement("td");
          tdNote.textContent = ev.sourceNote || "";

          tr.appendChild(tdName);
          tr.appendChild(tdOrig);
          tr.appendChild(tdScaled);
          tr.appendChild(tdGrams);
          tr.appendChild(tdNote);
          els.tbody.appendChild(tr);
        });
      }

      // Populate print-only kitchen card
      if (els.printCard) {
        const rowsHtml = evaluated.map((ev) => {
          const orig = ev.amount ? E.formatAmountClean(ev.amount) + (ev.unit ? "\u00a0" + (ev.unit === "cup" ? E.cupWord(ev.amount) : ev.unit) : "") : "\u2014";
          const sc = ev.scaledAmount ? E.formatAmountClean(ev.scaledAmount) + (ev.unit ? "\u00a0" + (ev.unit === "cup" ? E.cupWord(ev.scaledAmount) : ev.unit) : "") : "\u2014";
          const g = ev.scaledGrams !== null ? E.formatGrams(ev.scaledGrams) + "\u00a0g" : (ev.keepInSpoons ? "Kept in spoons" : "Not converted");
          return "<tr><td>" + escapeHtml(ev.name) + "</td><td>" + escapeHtml(orig) + "</td><td>" + escapeHtml(sc) + "</td><td><strong>" + escapeHtml(g) + "</strong></td></tr>";
        }).join("");

        els.printCard.innerHTML =
          '<div class="print-card-head"><h1>' + escapeHtml(state.title) + '</h1><span>Scaled ' + Number(state.factor.toFixed(2)) + '\u00d7</span></div>' +
          '<p class="print-card-meta">Cup system: ' + escapeHtml(sys.name) + ' \u00b7 Page size: ' + (state.pageSize === "a4" ? "A4" : "US Letter") + '</p>' +
          '<table><thead><tr><th>Ingredient</th><th>Original</th><th>Scaled</th><th>Weight</th></tr></thead><tbody>' + rowsHtml + '</tbody></table>' +
          '<div class="print-card-foot"><span>Sources: King Arthur Baking, USDA FoodData Central, Australian Women\u2019s Weekly</span><span>taredial.vercel.app</span></div>';
      }
    }

    function escapeHtml(s) {
      return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    }

    if (els.titleInput) {
      els.titleInput.addEventListener("input", () => {
        state.title = els.titleInput.value.trim() || "Untitled recipe";
        markEdited();
        renderScaler();
      });
    }

    if (els.pasteInput) {
      els.pasteInput.addEventListener("input", () => {
        state.rows = E.parseRecipeText(els.pasteInput.value);
        markEdited();
        renderScaler();
      });
    }

    els.sysKeys.forEach((b) => {
      b.addEventListener("click", () => {
        state.systemId = b.dataset.scalerSys;
        markEdited();
        renderScaler();
      });
    });

    els.factorChips.forEach((b) => {
      b.addEventListener("click", () => {
        state.factor = Number(b.dataset.factorChip);
        if (els.factorInput) els.factorInput.value = String(state.factor);
        markEdited();
        renderScaler();
      });
    });

    if (els.factorInput) {
      els.factorInput.addEventListener("input", () => {
        const val = E.parseAmount(els.factorInput.value);
        if (val) {
          state.factor = val;
          markEdited();
          renderScaler();
        }
      });
    }

    if (els.targetGramsInput) {
      els.targetGramsInput.addEventListener("input", () => {
        const avail = E.parseAmount(els.targetGramsInput.value);
        const row = state.rows[state.targetRowIdx];
        if (!avail || !row) return;
        const ev = E.evaluateRecipeRow(row, 1, state.systemId);
        const f = E.computeTargetWeightFactor(avail, ev.baseGrams);
        if (f) {
          state.factor = f;
          if (els.factorInput) els.factorInput.value = Number(f.toFixed(2)).toString();
          markEdited();
          renderScaler();
        }
      });
    }

    function updateServings() {
      const o = E.parseAmount(els.origServingsInput ? els.origServingsInput.value : "");
      const t = E.parseAmount(els.targetServingsInput ? els.targetServingsInput.value : "");
      if (o && t) {
        state.origServings = o;
        state.targetServings = t;
        state.factor = t / o;
        if (els.factorInput) els.factorInput.value = Number(state.factor.toFixed(2)).toString();
        markEdited();
        renderScaler();
      }
    }
    if (els.origServingsInput) els.origServingsInput.addEventListener("input", updateServings);
    if (els.targetServingsInput) els.targetServingsInput.addEventListener("input", updateServings);

    els.addUnitKeys.forEach((b) => {
      b.addEventListener("click", () => {
        addUnit = b.dataset.addUnit;
        renderScaler();
      });
    });

    if (els.addRowBtn) {
      els.addRowBtn.addEventListener("click", () => {
        const amt = E.parseAmount(els.addAmountInput ? els.addAmountInput.value : "1");
        if (!amt) return;
        const ing = E.getIngredient(addListbox ? addListbox.getValue() : "ap-flour");
        state.rows.push({
          amount: amt,
          unit: addUnit,
          ingredientId: ing.id,
          method: ing.defaultMethod || "default",
          name: ing.shortName,
          keepInSpoons: false,
          notConverted: false
        });
        if (els.pasteInput) els.pasteInput.value = rowsToText(state.rows);
        markEdited();
        renderScaler();
      });
    }

    els.pageSizeKeys.forEach((b) => {
      b.addEventListener("click", () => {
        state.pageSize = b.dataset.pageSize;
        renderScaler();
      });
    });

    if (els.primaryCta) {
      els.primaryCta.addEventListener("click", () => {
        const sys = E.getSystem(state.systemId);
        const evaluated = state.rows.map((r) => E.evaluateRecipeRow(r, state.factor, state.systemId));
        const lines = [
          state.title + " (Scaled " + Number(state.factor.toFixed(2)) + "\u00d7, " + sys.name + ")",
          ...evaluated.map((ev) => {
            const sc = ev.scaledAmount ? E.formatAmountClean(ev.scaledAmount) + (ev.unit ? " " + (ev.unit === "cup" ? E.cupWord(ev.scaledAmount) : ev.unit) : "") : "";
            const g = ev.scaledGrams !== null ? " = " + E.formatGrams(ev.scaledGrams) + " g" : "";
            return "- " + (sc ? sc + " " : "") + ev.name + g;
          }),
          "https://taredial.vercel.app/recipe-scaler"
        ];
        copyText(lines.join("\n")).then(() => setStatus("Copied scaled recipe to clipboard."));
      });
    }

    if (els.printBtn) els.printBtn.addEventListener("click", () => window.print());
    if (els.resetBtn) els.resetBtn.addEventListener("click", resetScaler);

    if (els.shareBtn) {
      els.shareBtn.addEventListener("click", () => {
        const code = encodeShare({
          v: 1,
          title: state.title,
          sys: state.systemId,
          factor: state.factor,
          rows: state.rows
        });
        const url = window.location.origin + "/recipe-scaler#r=" + code;
        copyText(url).then(() => setStatus("Share link copied."));
      });
    }

    if (els.saveBtn) {
      els.saveBtn.addEventListener("click", () => {
        const cur = readStore();
        const list = (cur && cur.savedRecipes) || [];
        const cleanTitle = state.title.replace(/\s*\(Sample\)$/i, "").trim() || "Saved recipe";
        const entry = {
          id: "r-" + Date.now(),
          kind: "recipe",
          title: cleanTitle,
          summary: state.rows.length + " lines \u00b7 " + Number(state.factor.toFixed(2)) + "\u00d7 \u00b7 " + E.getSystem(state.systemId).shortLabel,
          data: {
            title: cleanTitle,
            sys: state.systemId,
            factor: state.factor,
            rows: state.rows
          }
        };
        writeStore({ savedRecipes: [entry, ...list].slice(0, 25), preferredSystem: state.systemId });
        renderSavedPanel(openSavedRecipe);
        setStatus("Saved \u201c" + cleanTitle + "\u201d to your browser.");
      });
    }

    function openSavedRecipe(item) {
      if (item.kind === "conversion") {
        window.location.href = "/#s=" + encodeShare({
          v: 1,
          i: item.data.ingredientId,
          a: item.data.amount,
          u: item.data.unit,
          sys: item.data.systemId,
          m: item.data.methodId
        });
        return;
      }
      if (item.data) {
        state.title = item.data.title || item.title;
        state.systemId = E.getSystem(item.data.sys).id;
        state.factor = item.data.factor || 1;
        state.rows = Array.isArray(item.data.rows) ? item.data.rows : [];
        state.isSample = false;
        state.fromShare = false;
        if (els.titleInput) els.titleInput.value = state.title;
        if (els.pasteInput) els.pasteInput.value = rowsToText(state.rows);
        if (els.factorInput) els.factorInput.value = String(Number(state.factor.toFixed(2)));
        renderScaler();
        setStatus("Loaded \u201c" + state.title + "\u201d.");
      }
    }

    window.addEventListener("taredial:refresh-saved", () => renderSavedPanel(openSavedRecipe));

    function applyScalerHash() {
      const rawHash = window.location.hash || "";
      if (!rawHash.startsWith("#r=") && !rawHash.startsWith("#s=")) return false;
      const payload = rawHash.startsWith("#r=") ? decodeShare(rawHash.slice(3)) : null;
      if (payload && Array.isArray(payload.rows) && payload.rows.length) {
        state.title = String(payload.title || "Shared recipe");
        state.systemId = E.getSystem(payload.sys).id;
        state.factor = (typeof payload.factor === "number" && payload.factor > 0) ? payload.factor : 1;
        state.rows = payload.rows;
        state.isSample = false;
        state.fromShare = true;
        if (els.titleInput) els.titleInput.value = state.title;
        if (els.pasteInput) els.pasteInput.value = rowsToText(state.rows);
        if (els.factorInput) els.factorInput.value = String(Number(state.factor.toFixed(2)));
        showNotice("Opened a shared recipe. Your saved recipes were left as they were.", "ok", "Reset to sample", resetScaler);
      } else {
        showNotice("This link could not be read. Your saved recipes were left as they were.", "error");
      }
      return true;
    }

    window.addEventListener("hashchange", () => {
      if (applyScalerHash()) renderScaler();
    });

    // Check share hash OR restore saved store (never write on sample load)
    if (applyScalerHash()) {
      // handled by hash
    } else {
      const store = readStore();
      if (store) {
        if (store.preferredSystem && E.SYSTEMS[store.preferredSystem]) {
          state.systemId = store.preferredSystem;
        }
        if (store.lastRecipe && Array.isArray(store.lastRecipe.rows) && store.lastRecipe.rows.length) {
          state.title = store.lastRecipe.title || "My recipe";
          state.systemId = E.getSystem(store.lastRecipe.sys || state.systemId).id;
          state.factor = store.lastRecipe.factor || 1;
          state.rows = store.lastRecipe.rows;
          state.isSample = false;
          if (els.titleInput) els.titleInput.value = state.title;
          if (els.pasteInput) els.pasteInput.value = rowsToText(state.rows);
          if (els.factorInput) els.factorInput.value = String(Number(state.factor.toFixed(2)));
          showNotice("Restored your last recipe.", "", "Reset to sample", resetScaler);
        }
      }
    }

    renderScaler();
    renderSavedPanel(openSavedRecipe);
  }
})();
