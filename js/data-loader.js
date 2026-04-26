/**
 * Muco — CMS Data Loader
 * 
 * Lightweight script that fetches JSON content files managed by Decap CMS
 * and injects them into HTML elements via `data-cms` attributes.
 * 
 * Usage in HTML:
 *   <span data-cms="hero.heading_1">Fallback text</span>
 *   <div data-cms-list="why_muco_cards" data-cms-template="card-template"></div>
 *   <div data-cms-products="televisions"></div>
 * 
 * Falls back gracefully: if JSON fails to load, hardcoded HTML stays visible.
 */

(function () {
  'use strict';

  // ---- Helpers ----

  /**
   * Resolve a nested property from an object using dot notation.
   * e.g., resolve(obj, "hero.heading_1") → obj.hero.heading_1
   */
  function resolve(obj, path) {
    return path.split('.').reduce(function (acc, key) {
      return acc && acc[key] !== undefined ? acc[key] : null;
    }, obj);
  }

  /**
   * Fetch JSON from a URL, return parsed object or null on failure.
   */
  async function fetchJSON(url) {
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      return await res.json();
    } catch (e) {
      console.warn('[CMS Loader] Failed to fetch:', url, e);
      return null;
    }
  }

  /**
   * Escape HTML to prevent XSS when injecting CMS content.
   */
  function escapeHTML(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  // ---- Core: Simple text/html injection ----

  /**
   * Find all elements with `data-cms` attribute and replace their text
   * with the corresponding value from the data object.
   */
  function injectTextContent(data) {
    document.querySelectorAll('[data-cms]').forEach(function (el) {
      const key = el.getAttribute('data-cms');
      const value = resolve(data, key);
      if (value !== null && value !== undefined) {
        // If the attribute includes 'html', set innerHTML, otherwise textContent
        if (el.hasAttribute('data-cms-html')) {
          el.innerHTML = value;
        } else {
          el.textContent = value;
        }
      }
    });
  }

  // ---- Core: List rendering ----

  /**
   * Handle elements with `data-cms-list` — render arrays of items
   * using an inline template or a <template> element.
   */
  function injectLists(data) {
    document.querySelectorAll('[data-cms-list]').forEach(function (container) {
      const key = container.getAttribute('data-cms-list');
      const items = resolve(data, key);
      if (!Array.isArray(items) || items.length === 0) return;

      const templateId = container.getAttribute('data-cms-template');
      const templateEl = templateId ? document.getElementById(templateId) : null;

      if (!templateEl) return;

      // Clear existing children (the hardcoded fallback)
      container.innerHTML = '';

      items.forEach(function (item) {
        const clone = templateEl.content.cloneNode(true);
        // Fill in data-cms-field attributes within the template
        clone.querySelectorAll('[data-cms-field]').forEach(function (field) {
          const fieldKey = field.getAttribute('data-cms-field');
          const val = item[fieldKey];
          if (val !== null && val !== undefined) {
            if (field.tagName === 'IMG') {
              field.src = val;
            } else {
              field.textContent = val;
            }
          }
        });
        // Handle data-cms-features (array → tags)
        clone.querySelectorAll('[data-cms-features]').forEach(function (featsEl) {
          const feats = item.features || item[featsEl.getAttribute('data-cms-features')];
          if (Array.isArray(feats)) {
            featsEl.innerHTML = feats.map(function (f) {
              return '<span class="product-feature-tag">' + escapeHTML(f) + '</span>';
            }).join('');
          }
        });
        container.appendChild(clone);
      });
    });
  }

  // ---- Core: Products rendering ----

  /**
   * Fetch all product JSON files from a manifest and render product cards.
   * Uses a <template> element for card structure.
   */
  async function renderProducts() {
    const containers = document.querySelectorAll('[data-cms-products]');
    if (containers.length === 0) return;

    // Fetch the product manifest (list of product files)
    // We'll use the products directory index approach
    const manifestRes = await fetchJSON('/content/products/_index.json');
    let productFiles = [];

    if (manifestRes && Array.isArray(manifestRes.files)) {
      productFiles = manifestRes.files;
    } else {
      // Fallback: try known product files
      productFiles = [
        'muco-24-hd-led-tv.json',
        'muco-32-hd-smart-tv.json',
        'muco-43-fhd-smart-tv.json',
        'muco-50-4k-smart-tv.json',
        'muco-55-4k-smart-tv.json',
        'muco-40-fhd-led-tv.json',
        'muco-1ton-3star-ac.json',
        'muco-1-5ton-3star-ac.json',
        'muco-1-5ton-5star-inverter-ac.json',
        'muco-2ton-3star-ac.json',
        'muco-1ton-5star-inverter-ac.json',
        'muco-2ton-5star-inverter-ac.json'
      ];
    }

    // Fetch all products in parallel
    const products = (await Promise.all(
      productFiles.map(function (f) {
        return fetchJSON('/content/products/' + f);
      })
    )).filter(Boolean);

    // Sort by order
    products.sort(function (a, b) { return (a.order || 99) - (b.order || 99); });

    containers.forEach(function (container) {
      const filter = container.getAttribute('data-cms-products'); // e.g., "television" or "ac" or "all"
      const templateEl = document.getElementById(container.getAttribute('data-cms-template'));
      if (!templateEl) return;

      let filtered = products;
      if (filter === 'television') {
        filtered = products.filter(function (p) {
          return p.category === 'LED TV' || p.category === 'Smart TV';
        });
      } else if (filter === 'ac') {
        filtered = products.filter(function (p) {
          return p.category === 'Split AC' || p.category === 'Inverter AC';
        });
      }

      if (filtered.length === 0) return;

      // Clear hardcoded content
      container.innerHTML = '';

      filtered.forEach(function (product) {
        const clone = templateEl.content.cloneNode(true);
        const card = clone.querySelector('.product-card') || clone.firstElementChild;

        if (card) card.setAttribute('data-product-id', product.product_id || '');

        // Fill fields
        clone.querySelectorAll('[data-cms-field]').forEach(function (el) {
          const key = el.getAttribute('data-cms-field');
          const val = product[key];
          if (val === null || val === undefined) return;
          if (el.tagName === 'IMG') {
            el.src = val;
            el.alt = 'Muco ' + (product.title || '');
          } else {
            el.textContent = val;
          }
        });

        // Badge
        const badgeEl = clone.querySelector('[data-cms-badge]');
        if (badgeEl) {
          if (product.badge) {
            badgeEl.textContent = product.badge;
            badgeEl.style.display = '';
          } else {
            badgeEl.style.display = 'none';
          }
        }

        // Features
        clone.querySelectorAll('[data-cms-features]').forEach(function (el) {
          if (Array.isArray(product.features)) {
            el.innerHTML = product.features.map(function (f) {
              return '<span class="product-feature-tag">' + escapeHTML(f) + '</span>';
            }).join('');
          }
        });

        container.appendChild(clone);
      });
    });
  }

  // ---- Initialization ----

  async function init() {
    // Determine which page content to load based on data-cms-page attribute on <body>
    const page = document.body.getAttribute('data-cms-page');
    if (!page) return; // No CMS integration on this page

    // Load page content
    const pageData = await fetchJSON('/content/pages/' + page + '.json');
    if (pageData) {
      injectTextContent(pageData);
      injectLists(pageData);
    }

    // Load site settings for shared elements (footer, contact info, etc.)
    const siteData = await fetchJSON('/content/settings/site.json');
    if (siteData) {
      // Inject site-level data using data-cms-site attribute
      document.querySelectorAll('[data-cms-site]').forEach(function (el) {
        const key = el.getAttribute('data-cms-site');
        const value = resolve(siteData, key);
        if (value !== null && value !== undefined) {
          el.textContent = value;
        }
      });
    }

    // Render products if applicable
    await renderProducts();
  }

  // Run after DOM is ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
