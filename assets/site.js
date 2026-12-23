/* D2D Audit tutorials site: renders the player and walkthrough from media/tutorial-chapters.json. */
(function () {
  "use strict";
  var MANIFEST = "media/tutorial-chapters.json";

  function fmt(t) {
    t = Math.max(0, Math.round(t));
    return Math.floor(t / 60) + ":" + String(t % 60).padStart(2, "0");
  }
  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === "text") node.textContent = attrs[k];
      else if (k.indexOf("on") === 0) node.addEventListener(k.slice(2), attrs[k]);
      else node.setAttribute(k, attrs[k]);
    });
    (children || []).forEach(function (c) {
      if (c) node.appendChild(c);
    });
    return node;
  }
  function load(url) {
    return fetch(url || MANIFEST, { cache: "no-cache" }).then(function (r) {
      if (!r.ok) throw new Error("manifest " + r.status);
      return r.json();
    });
  }

  // Light/dark theme. assets/theme.js applies the saved choice before first paint.
  function initThemeToggle() {
    var btn = document.getElementById("theme-toggle");
    if (!btn) return;
    function label() {
      var dark = document.documentElement.getAttribute("data-theme") !== "light";
      btn.textContent = dark ? "Light mode" : "Dark mode";
      btn.setAttribute("aria-pressed", dark ? "false" : "true");
    }
    btn.addEventListener("click", function () {
      var next = document.documentElement.getAttribute("data-theme") === "light" ? "dark" : "light";
      document.documentElement.setAttribute("data-theme", next);
      try {
        localStorage.setItem("d2d-theme", next);
      } catch (e) {
        /* storage may be blocked; the toggle still works for this page */
      }
      label();
    });
    label();
  }
  document.addEventListener("DOMContentLoaded", initThemeToggle);
  function deepLink(m, route) {
    var base = (m.liveDemo || "https://d2d-audit-web.onrender.com/").replace(/\/?$/, "/");
    return !route || route === "/login" ? base : base + "#" + route;
  }

  function renderPlayer(opts) {
    opts = opts || {};
    var base = opts.base || "media/";
    var video = document.getElementById("video");
    var list = document.getElementById("chapter-list");
    return load(opts.manifest || MANIFEST)
      .then(function (m) {
        if (opts.setSource) {
          video.src = base + m.videoFile;
          if (m.poster) video.poster = base + m.poster;
          if (m.captionsFile) {
            video.appendChild(el("track", { kind: "captions", src: base + m.captionsFile, srclang: "en", label: "English", default: "" }));
          }
        }
        var title = document.getElementById("title");
        if (title && !opts.keepTitle) title.textContent = m.title || document.title;
        document.getElementById("meta").textContent =
          fmt(m.totalDurationSeconds) + " · " + m.resolution + " · captions on by default";
        var buttons = m.chapters.map(function (c) {
          var b = el("button", {
            type: "button",
            onclick: function () {
              video.currentTime = c.startTime + 0.05;
              video.play();
            },
          }, [
            el("span", {}, [el("b", { text: c.number + ". " + c.title }), el("small", { text: c.summary || "" })]),
            el("span", { class: "kbd", text: fmt(c.startTime) }),
          ]);
          list.appendChild(el("li", {}, [b]));
          return b;
        });
        video.addEventListener("timeupdate", function () {
          m.chapters.forEach(function (c, i) {
            var on = video.currentTime >= c.startTime && video.currentTime < c.endTime;
            buttons[i].setAttribute("aria-current", on ? "true" : "false");
          });
        });
        var clips = document.getElementById("clips");
        var clipCount = 0;
        m.chapters.forEach(function (c) {
          if (!c.clip || !clips) return;
          clipCount++;
          clips.appendChild(
            el("div", { class: "card" }, [
              el("video", { src: base + c.clip, controls: "", preload: "none", poster: c.poster ? base + c.poster : base + "poster.jpg" }),
              el("div", { class: "body" }, [
                el("h3", { text: c.title }),
                el("p", { text: c.summary + " (" + fmt(c.duration) + ")" }),
              ]),
            ]),
          );
        });
        var clipSection = document.getElementById("clips-section");
        if (clipSection) clipSection.hidden = clipCount === 0;
        return m;
      })
      .catch(function (e) {
        list.appendChild(el("li", { text: "Chapter list unavailable (" + e.message + ")." }));
        throw e;
      });
  }

  // Security tutorial: shows the player when media/security/ has been published, otherwise the coming-soon card.
  function renderSecurity() {
    var player = document.getElementById("security-player");
    var soon = document.getElementById("coming-soon");
    load("media/security/tutorial-chapters.json")
      .then(function () {
        player.hidden = false;
        soon.hidden = true;
        return renderPlayer({ base: "media/security/", manifest: "media/security/tutorial-chapters.json", setSource: true, keepTitle: true });
      })
      .catch(function () {
        player.hidden = true;
        soon.hidden = false;
      });
  }

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement("script");
      s.src = src;
      s.onload = resolve;
      s.onerror = function () {
        reject(new Error("could not load " + src));
      };
      document.head.appendChild(s);
    });
  }

  // Public-safe documentation excerpts, rendered from docs/*.md (listed in docs/index.json).
  function renderDocs() {
    var nav = document.getElementById("doc-nav");
    var box = document.getElementById("doc");
    var params = new URLSearchParams(location.search);
    fetch("docs/index.json", { cache: "no-cache" })
      .then(function (r) {
        if (!r.ok) throw new Error("docs index " + r.status);
        return r.json();
      })
      .then(function (index) {
        var ids = index.docs.map(function (d) {
          return d.id;
        });
        var current = ids.indexOf(params.get("doc")) >= 0 ? params.get("doc") : ids[0];
        index.docs.forEach(function (d) {
          var a = el("a", { href: "docs.html?doc=" + encodeURIComponent(d.id), text: d.title, title: d.summary || "" });
          if (d.id === current) a.setAttribute("aria-current", "page");
          nav.appendChild(a);
        });
        nav.appendChild(el("a", { href: "docs/" + current + ".md", text: "View Markdown source" }));
        return Promise.all([
          fetch("docs/" + current + ".md", { cache: "no-cache" }).then(function (r) {
            if (!r.ok) throw new Error(current + ".md " + r.status);
            return r.text();
          }),
          window.marked ? Promise.resolve() : loadScript("https://cdn.jsdelivr.net/npm/marked@12/marked.min.js"),
        ]).then(function (res) {
          box.innerHTML = window.marked.parse(res[0]);
          box.querySelectorAll("a[href]").forEach(function (a) {
            var m = /^([A-Za-z0-9_-]+)\.md(#.*)?$/.exec(a.getAttribute("href"));
            if (m && ids.indexOf(m[1]) >= 0) a.setAttribute("href", "docs.html?doc=" + m[1] + (m[2] || ""));
          });
          var diagrams = Array.prototype.slice.call(box.querySelectorAll("pre > code.language-mermaid"));
          if (!diagrams.length) return;
          // Diagrams render one at a time; a diagram that fails to parse stays visible as source.
          return loadScript("https://cdn.jsdelivr.net/npm/mermaid@10/dist/mermaid.min.js")
            .then(function () {
              window.mermaid.initialize({ startOnLoad: false, theme: "default", securityLevel: "strict" });
              return diagrams.reduce(function (chain, code, i) {
                return chain.then(function () {
                  return window.mermaid.render("d2d-diagram-" + i, code.textContent).then(
                    function (out) {
                      var fig = el("div", { class: "mermaid" });
                      fig.innerHTML = out.svg;
                      code.parentNode.parentNode.replaceChild(fig, code.parentNode);
                    },
                    function () {
                      var stray = document.getElementById("dd2d-diagram-" + i);
                      if (stray) stray.remove();
                    }
                  );
                });
              }, Promise.resolve());
            })
            .catch(function () {});
        });
      })
      .catch(function (e) {
        box.textContent = "Documentation unavailable (" + e.message + ").";
      });
  }

  function renderWalkthrough() {
    var stepsNav = document.getElementById("steps");
    var stepBox = document.getElementById("step");
    var bar = document.getElementById("progress-bar");
    load()
      .then(function (m) {
        var chapterTitle = {};
        m.chapters.forEach(function (c) {
          chapterTitle[c.id] = c.title;
        });
        var steps = (m.scenes || []).filter(function (s) {
          return s.still;
        });
        var buttons = [];
        var lastChapter = null;
        steps.forEach(function (s, i) {
          if (s.chapter !== lastChapter) {
            stepsNav.appendChild(el("div", { class: "chap", text: chapterTitle[s.chapter] || s.chapter }));
            lastChapter = s.chapter;
          }
          var b = el("button", { type: "button", text: i + 1 + ". " + s.title, onclick: function () { show(i); } });
          buttons.push(b);
          stepsNav.appendChild(b);
        });
        var current = 0;
        function show(i) {
          current = Math.max(0, Math.min(steps.length - 1, i));
          var s = steps[current];
          buttons.forEach(function (b, j) {
            b.setAttribute("aria-current", j === current ? "true" : "false");
          });
          bar.style.width = ((current + 1) / steps.length) * 100 + "%";
          stepBox.innerHTML = "";
          stepBox.appendChild(el("h2", { text: "Step " + (current + 1) + " of " + steps.length + ": " + s.title }));
          stepBox.appendChild(el("img", { src: "media/" + s.still, alt: s.title + " screen", loading: "lazy" }));
          stepBox.appendChild(el("p", { class: "narr", text: s.narration }));
          stepBox.appendChild(
            el("div", { class: "row" }, [
              el("button", { type: "button", text: "← Back", onclick: function () { show(current - 1); } }),
              el("button", { type: "button", text: "Next →", onclick: function () { show(current + 1); } }),
              el("a", { class: "cta", href: deepLink(m, s.route), target: "_blank", rel: "noopener", text: "Open this screen in the live demo" }),
              el("a", { href: "./#t=" + s.startTime, text: "Watch this moment (" + fmt(s.startTime) + ")" }),
            ]),
          );
        }
        document.addEventListener("keydown", function (e) {
          if (e.key === "ArrowRight") show(current + 1);
          if (e.key === "ArrowLeft") show(current - 1);
        });
        if (steps.length) show(0);
        else stepBox.textContent = "Step-by-step screenshots are not published for this build yet. Watch the video instead.";
      })
      .catch(function (e) {
        stepBox.textContent = "Walkthrough unavailable (" + e.message + ").";
      });
  }

  // Support index.html#t=SECONDS deep links from the walkthrough.
  window.addEventListener("load", function () {
    var v = document.getElementById("video");
    var match = /#t=([\d.]+)/.exec(location.hash);
    if (v && match) {
      var seek = function () {
        v.currentTime = parseFloat(match[1]);
      };
      if (v.readyState >= 1) seek();
      else v.addEventListener("loadedmetadata", seek, { once: true });
    }
  });

  window.D2DTutorials = {
    renderPlayer: renderPlayer,
    renderWalkthrough: renderWalkthrough,
    renderSecurity: renderSecurity,
    renderDocs: renderDocs,
  };
})();
