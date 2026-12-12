/**
 * BRIDY — Local Requirement Analysis Engine & Frontend Controller
 * "Clarity before commitment."
 *
 * Part 1: Pure, browser-local requirement analysis engine (no external APIs).
 * Part 2: UI rendering, editable deliverables, brief export, and event handling.
 */

(() => {
  "use strict";

  // ===========================================================================
  // PART 1: REQUIREMENT ANALYSIS ENGINE (Pure / Stateless)
  // ===========================================================================

  /**
   * Splits source text into verbatim sentence objects with exact character spans.
   */
  function splitSentences(sourceText) {
    const sentences = [];
    const regex = /[^.!?\n]+[.!?]?/g;
    let match;

    while ((match = regex.exec(sourceText)) !== null) {
      const raw = match[0];
      const trimmed = raw.trim();
      if (!trimmed) continue;

      const leadingSpaces = raw.indexOf(trimmed);
      const start = match.index + leadingSpaces;
      const end = start + trimmed.length;
      sentences.push({
        text: sourceText.slice(start, end),
        start,
        end,
      });
    }

    return sentences;
  }

  /**
   * Returns a verbatim slice from sourceText (sentence or narrower clause if long)
   * containing the match at [matchIndex, matchIndex + matchLength].
   */
  function extractVerbatimContext(sourceText, matchIndex, matchLength) {
    const sentences = splitSentences(sourceText);
    const matchEnd = matchIndex + matchLength;

    const owner = sentences.find(
      (s) => matchIndex >= s.start && matchEnd <= s.end
    );

    if (!owner) {
      return sourceText.slice(matchIndex, matchIndex + matchLength).trim();
    }

    if (owner.text.length <= 150) {
      return owner.text;
    }

    // For very long sentences, narrow down to the comma/semicolon clause verbatim
    let clauseStart = owner.start;
    let clauseEnd = owner.end;
    const before = sourceText.slice(owner.start, matchIndex);
    const lastSep = Math.max(before.lastIndexOf(","), before.lastIndexOf(";"));
    if (lastSep !== -1) {
      clauseStart = owner.start + lastSep + 1;
    }

    const after = sourceText.slice(matchEnd, owner.end);
    const nextComma = after.indexOf(",");
    const nextSemi = after.indexOf(";");
    const candidates = [nextComma, nextSemi].filter((i) => i !== -1);
    if (candidates.length > 0) {
      clauseEnd = matchEnd + Math.min(...candidates);
    }

    return sourceText.slice(clauseStart, clauseEnd).trim();
  }

  /**
   * Helper to run a regex once and return exact verbatim match + index.
   */
  function matchFirst(sourceText, regex) {
    const flags = regex.flags.replace("g", "");
    const safeRegex = new RegExp(regex.source, flags);
    const m = safeRegex.exec(sourceText);
    if (!m) return null;
    return {
      text: m[0],
      groups: m.slice(1),
      index: m.index,
    };
  }

  /**
   * Helper to run a global regex safely and return all matches.
   */
  function matchAll(sourceText, regex) {
    const flags = regex.flags.includes("g") ? regex.flags : `${regex.flags}g`;
    const safeRegex = new RegExp(regex.source, flags);
    const results = [];
    let m;
    while ((m = safeRegex.exec(sourceText)) !== null) {
      results.push({
        text: m[0],
        groups: m.slice(1),
        index: m.index,
      });
      if (m[0].length === 0) safeRegex.lastIndex += 1;
    }
    return results;
  }

  function toTitleCase(str) {
    return str
      .trim()
      .replace(/\s+/g, " ")
      .replace(/\b\w/g, (c) => c.toUpperCase());
  }

  /**
   * Extracts explicitly stated requirements from client text.
   * Never converts implications into confirmed requirements.
   */
  function extractConfirmed(sourceText) {
    const confirmed = [];
    const seenKeys = new Set();

    function addConfirmed(key, item) {
      if (seenKeys.has(key)) return;
      seenKeys.add(key);
      confirmed.push({
        id: `confirmed-${key}`,
        classification: "Confirmed",
        ...item,
      });
    }

    // 1. Project Type (most specific patterns first)
    const projectTypeRules = [
      {
        key: "project-ecommerce",
        type: "ecommerce",
        regex: /\b(e-?commerce\s+(?:website|site|web\s*app|store|platform)|online\s+(?:store|shop))\b/i,
        label: "E-commerce website",
        explanation: "Client explicitly requested an e-commerce website / online store.",
      },
      {
        key: "project-portfolio",
        type: "portfolio",
        regex: /\b(portfolio\s+(?:website|site|web\s*app))\b/i,
        label: "Portfolio website",
        explanation: "Client explicitly requested a portfolio website.",
      },
      {
        key: "project-restaurant-onepage",
        type: "restaurant",
        regex: /\b((?:one-page|single-page)\s+restaurant\s+(?:website|site))\b/i,
        label: "One-page restaurant website",
        explanation: "Client explicitly stated a one-page restaurant website.",
      },
      {
        key: "project-restaurant",
        type: "restaurant",
        regex: /\b(restaurant\s+(?:website|site)|website\s+for\s+(?:my|our|a)\s+restaurant)\b/i,
        label: "Restaurant website",
        explanation: "Client explicitly requested a restaurant website.",
      },
      {
        key: "project-mobile-app",
        type: "mobile_app",
        regex: /\b((?:(?:android|ios|mobile)\s+)?(?:fitness\s+tracking|workout|booking|delivery|chat|finance|learning)?\s*(?:mobile\s+)?(?:app|application))\b/i,
        label: null, // derived dynamically from match
        explanation: "Client explicitly requested this application type.",
      },
      {
        key: "project-onepage-website",
        type: "website",
        regex: /\b((?:one-page|single-page)\s+(?:website|site))\b/i,
        label: "One-page website",
        explanation: "Client explicitly requested a single-page website layout.",
      },
      {
        key: "project-web-app",
        type: "web_app",
        regex: /\b(web\s*application|web\s*app|saas\s+platform|dashboard\s+app)\b/i,
        label: "Web application",
        explanation: "Client explicitly requested a web application.",
      },
      {
        key: "project-website",
        type: "website",
        regex: /\b(website|web\s*site)\b/i,
        label: "Website",
        explanation: "Client explicitly requested a website.",
      },
    ];

    let detectedProjectType = null;
    for (const rule of projectTypeRules) {
      const m = matchFirst(sourceText, rule.regex);
      if (m) {
        const cleanMatch = m.text.replace(/\s+/g, " ").trim();
        // Avoid matching generic "website" if a specific website type was already captured
        if (rule.key === "project-website" && detectedProjectType) {
          break;
        }
        detectedProjectType = rule.type;
        const computedLabel =
          rule.label ||
          toTitleCase(
            cleanMatch.replace(/^(simple|modern|basic|new)\s+/i, "")
          );
        addConfirmed("project_type", {
          category: "project_type",
          projectType: rule.type,
          label: computedLabel,
          quote: m.text.trim(),
          reason: "Explicit project type",
          explanation: rule.explanation,
        });
        if (rule.type !== "website") {
          break;
        }
      }
    }

    // 2. Business / Domain Context
    const domainMatch = matchFirst(
      sourceText,
      /\b(for\s+(?:my|our|a)\s+[a-z0-9\s-]{2,30}?(?:business|company|brand|store|shop|studio|agency|clinic|startup))\b/i
    );
    if (domainMatch) {
      addConfirmed("business_domain", {
        category: "domain",
        label: toTitleCase(domainMatch.text.replace(/^for\s+(?:my|our|a)\s+/i, "")),
        quote: domainMatch.text.trim(),
        reason: "Explicit business context",
        explanation: "Client explicitly named the business domain this project is for.",
      });
    }

    // 3. Platform / Device Compatibility
    const platformRules = [
      {
        key: "platform_android",
        regex: /\b(android)\b/i,
        label: "Android platform",
        explanation: "Client explicitly specified Android as the target platform.",
      },
      {
        key: "platform_ios",
        regex: /\b(ios|iphone|ipad)\b/i,
        label: "iOS platform",
        explanation: "Client explicitly specified iOS as a target platform.",
      },
      {
        key: "platform_mobile_web",
        regex: /\b(mobile-friendly|works?\s+on\s+mobile|mobile\s+responsive|responsive\s+(?:design|layout)|mobile\s+support)\b/i,
        label: "Mobile compatibility",
        explanation: "Client explicitly required the site to work well on mobile devices.",
      },
      {
        key: "platform_desktop",
        regex: /\b(desktop\s+(?:and\s+mobile|browser|version|support))\b/i,
        label: "Desktop support",
        explanation: "Client explicitly requested desktop support.",
      },
    ];

    platformRules.forEach((rule) => {
      const m = matchFirst(sourceText, rule.regex);
      if (m) {
        addConfirmed(rule.key, {
          category: "platform",
          label: rule.label,
          quote: extractVerbatimContext(sourceText, m.index, m.text.length),
          reason: "Explicit platform",
          explanation: rule.explanation,
        });
      }
    });

    // 4. Target Audience (only when explicitly mentioned)
    const audienceMatch = matchFirst(
      sourceText,
      /\b(customers|shoppers|patients|students|athletes|runners|diners|visitors|clients|recruiters|b2b\s+buyers|employees)\b/i
    );
    if (audienceMatch) {
      addConfirmed("audience", {
        category: "audience",
        label: `Target users: ${audienceMatch.text.toLowerCase()}`,
        quote: extractVerbatimContext(
          sourceText,
          audienceMatch.index,
          audienceMatch.text.length
        ),
        reason: "Explicit user group",
        explanation: "Client explicitly referenced who will use the product.",
      });
    }

    // 5. Required Pages & Sections
    // 5a. Explicit named page phrases (e.g., "homepage", "product listing page", "contact page")
    const explicitPageRegex =
      /\b(home\s*page|homepage|landing\s+page|product\s+listing\s+page|products?\s+page|product\s+detail\s+page|about\s+(?:us\s+)?page|contact\s+page|pricing\s+page|blog\s+page|faq\s+page|checkout\s+page|cart\s+page|login\s+page|sign\s*up\s+page|services?\s+page|menu\s+page|gallery\s+page|reservations?\s+page)\b/gi;
    matchAll(sourceText, explicitPageRegex).forEach((m) => {
      const normalized = m.text.toLowerCase().replace(/\s+/g, " ").trim();
      const key = `page_${normalized.replace(/[^a-z0-9]/g, "_")}`;
      addConfirmed(key, {
        category: "pages",
        label: toTitleCase(normalized),
        quote: m.text.trim(),
        reason: "Explicit page",
        explanation: `Client explicitly requested a "${m.text.trim()}".`,
      });
    });

    // 5b. Listed sections/pages like "with Home, About, Projects and Contact sections"
    const listContainerRegex =
      /\bwith\s+(?:the\s+)?([a-z0-9,\s&-]{3,80}?)\s+(sections|pages)\b/gi;
    const ignoredPageTokens = new Set(["separate", "multiple", "several", "various", "following", "some", "all"]);
    matchAll(sourceText, listContainerRegex).forEach((m) => {
      const listRaw = m.groups[0];
      const unit = m.groups[1].toLowerCase().replace(/s$/, "");
      const parts = listRaw
        .split(/\s*(?:,|and|&)\s*/i)
        .map((p) => p.replace(/^(?:the|a|an)\s+/i, "").trim())
        .filter((p) => p.length >= 2 && p.length <= 28 && !ignoredPageTokens.has(p.toLowerCase()));

      parts.forEach((part) => {
        const key = `page_${part.toLowerCase().replace(/[^a-z0-9]/g, "_")}`;
        addConfirmed(key, {
          category: "pages",
          label: `${toTitleCase(part)} ${unit}`,
          quote: m.text.trim(),
          reason: `Explicit ${unit}`,
          explanation: `Client explicitly named "${part}" among the required ${unit}s.`,
        });
      });
    });

    // 5c. Catch "separate pages for the menu, gallery and reservations" where "pages" precedes "for"
    const pagesForRegex =
      /\b(?:separate\s+)?(pages|sections)\s+(?:for|including|such\s+as)(?:\s+the)?\s+([a-z0-9,\s&-]{3,80}?)(?=[.!?\n]|$)/gi;
    matchAll(sourceText, pagesForRegex).forEach((m) => {
      const unit = m.groups[0].toLowerCase().replace(/s$/, "");
      const listRaw = m.groups[1];
      const parts = listRaw
        .split(/\s*(?:,|and|&)\s*/i)
        .map((p) => p.replace(/^(?:the|a|an)\s+/i, "").trim())
        .filter((p) => p.length >= 2 && p.length <= 28);

      parts.forEach((part) => {
        const key = `page_${part.toLowerCase().replace(/[^a-z0-9]/g, "_")}`;
        addConfirmed(key, {
          category: "pages",
          label: `${toTitleCase(part)} ${unit}`,
          quote: m.text.trim(),
          reason: `Explicit ${unit}`,
          explanation: `Client explicitly listed "${part}" as a required ${unit}.`,
        });
      });
    });

    // 6. Explicit Functionality & Features (strictly non-inferential!)
    const featureRules = [
      {
        key: "feat_browse_products",
        regex: /\b(browse\s+products?)\b/i,
        label: "Product browsing",
        explanation: "Client explicitly requested the ability for users to browse products.",
      },
      {
        key: "feat_cart",
        regex: /\b(add\s+(?:them|items|products)?\s*to\s+(?:their\s+|the\s+)?cart|shopping\s+cart)\b/i,
        label: "Shopping cart functionality",
        explanation:
          "Client explicitly requested cart functionality. Note: This does NOT confirm online payment or checkout gateway integration.",
      },
      {
        key: "feat_payment",
        regex: /\b(online\s+payments?|payment\s+(?:gateway|integration|processing)|stripe|razorpay|paypal|upi\s+checkout)\b/i,
        label: "Online payment integration",
        explanation: "Client explicitly requested online payment processing.",
      },
      {
        key: "feat_workout_tracking",
        regex: /\b(workout\s+tracking|track\s+workouts?)\b/i,
        label: "Workout tracking",
        explanation: "Client explicitly requested workout tracking functionality.",
      },
      {
        key: "feat_progress_reports",
        regex: /\b(progress\s+reports?|workout\s+reports?)\b/i,
        label: "Progress reports",
        explanation: "Client explicitly requested progress reporting functionality.",
      },
      {
        key: "feat_contact_form",
        regex: /\b(contact\s+form|inquiry\s+form)\b/i,
        label: "Contact form",
        explanation: "Client explicitly requested a contact form.",
      },
      {
        key: "feat_search",
        regex: /\b(search\s+(?:bar|feature|functionality|filter)|product\s+search)\b/i,
        label: "Search functionality",
        explanation: "Client explicitly requested search functionality.",
      },
      {
        key: "feat_auth",
        regex: /\b(user\s+(?:login|accounts?|registration|authentication)|sign\s+in)\b/i,
        label: "User accounts / login",
        explanation: "Client explicitly requested user login or account functionality.",
      },
      {
        key: "feat_booking",
        regex: /\b(online\s+(?:booking|reservation)\s+(?:system|engine|form)|table\s+booking\s+system)\b/i,
        label: "Booking / reservation system",
        explanation: "Client explicitly requested an interactive booking or reservation system.",
      },
      {
        key: "feat_blog",
        regex: /\b(blog\s+(?:system|functionality|posts?))\b/i,
        label: "Blog functionality",
        explanation: "Client explicitly requested blog publishing capability.",
      },
    ];

    featureRules.forEach((rule) => {
      const m = matchFirst(sourceText, rule.regex);
      if (m) {
        addConfirmed(rule.key, {
          category: "functionality",
          label: rule.label,
          quote: extractVerbatimContext(sourceText, m.index, m.text.length),
          reason: "Explicit feature",
          explanation: rule.explanation,
        });
      }
    });

    // 7. Explicit Design / Theme Specifications (concrete only, never vague adjectives)
    const designRules = [
      {
        key: "design_bw",
        regex: /\b(black\s+and\s+white\s+theme|monochrome\s+theme)\b/i,
        label: "Black and white color theme",
        explanation: "Client explicitly specified a black and white visual theme.",
      },
      {
        key: "design_dark_light",
        regex: /\b((?:dark|light)\s+(?:mode|theme))\b/i,
        label: null,
        explanation: "Client explicitly specified a visual theme polarity.",
      },
      {
        key: "design_hex",
        regex: /(#[0-9a-fA-F]{6}|#[0-9a-fA-F]{3})\b/,
        label: null,
        explanation: "Client explicitly provided a color hex value.",
      },
      {
        key: "design_ref_url",
        regex: /(https?:\/\/[^\s,]+)/i,
        label: "Design / reference URL provided",
        explanation: "Client explicitly shared a reference link.",
      },
    ];

    designRules.forEach((rule) => {
      const m = matchFirst(sourceText, rule.regex);
      if (m) {
        addConfirmed(rule.key, {
          category: "design",
          label: rule.label || toTitleCase(m.text),
          quote: extractVerbatimContext(sourceText, m.index, m.text.length),
          reason: "Explicit design spec",
          explanation: rule.explanation,
        });
      }
    });

    // 8. Content & Assets Status
    const provideContentMatch = matchFirst(
      sourceText,
      /\b((?:i|we)\s+will\s+provide\s+(?:the\s+)?(?:images|photos|content|copy|text|assets)(?:\s+and\s+(?:images|photos|content|copy|text|assets))?|(?:images|photos|content|copy)\s+(?:are|is)\s+ready)\b/i
    );
    if (provideContentMatch) {
      addConfirmed("content_provided", {
        category: "content",
        label: "Client will provide images and content",
        quote: extractVerbatimContext(
          sourceText,
          provideContentMatch.index,
          provideContentMatch.text.length
        ),
        reason: "Explicit asset ownership",
        explanation: "Client explicitly confirmed they will supply the images and written content.",
      });
    }

    const noContentMatch = matchFirst(
      sourceText,
      /\b((?:i|we)\s+(?:haven't|have\s+not|don't|do\s+not)\s+(?:prepared|have|created)\s+(?:the\s+)?(?:content|copy|images|assets)|content\s+(?:is\s+not\s+ready|next\s+week))\b/i
    );
    if (noContentMatch) {
      addConfirmed("content_not_ready", {
        category: "content",
        label: "Content not prepared yet",
        quote: extractVerbatimContext(
          sourceText,
          noContentMatch.index,
          noContentMatch.text.length
        ),
        reason: "Explicit content status",
        explanation: "Client explicitly stated that project content is not prepared yet.",
      });
    }

    // 9. Explicit Budget
    const budgetRegex =
      /((?:₹|\$|€|£)\s?\d[\d,]*(?:\.\d{1,2})?(?:\s*[kKmM])?|\b\d[\d,]*(?:\.\d{1,2})?\s?(?:INR|USD|EUR|GBP|rupees|dollars|euros|pounds)\b)/i;
    const budgetMatch = matchFirst(sourceText, budgetRegex);
    if (budgetMatch) {
      addConfirmed("budget", {
        category: "budget",
        label: `Budget: ${budgetMatch.text.trim()}`,
        quote: extractVerbatimContext(
          sourceText,
          budgetMatch.index,
          budgetMatch.text.length
        ),
        reason: "Explicit budget",
        explanation: "Client explicitly stated a budget figure.",
      });
    }

    // 10. Explicit Deadline / Timeline
    const deadlineRegex =
      /\b(tomorrow|today|next\s+week|next\s+month|this\s+week|within\s+\d+\s+(?:days?|weeks?|months?)|(?:in\s+)?(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:days?|weeks?|months?)|by\s+(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+\d{1,2}(?:st|nd|rd|th)?)\b/i;
    const deadlineMatch = matchFirst(sourceText, deadlineRegex);
    if (deadlineMatch) {
      addConfirmed("deadline", {
        category: "deadline",
        label: `Timeline / Deadline: ${deadlineMatch.text.trim()}`,
        quote: extractVerbatimContext(
          sourceText,
          deadlineMatch.index,
          deadlineMatch.text.length
        ),
        reason: "Explicit timeline",
        explanation: "Client explicitly stated a target delivery timeframe or deadline.",
      });
    }

    // 11. Hosting & Deployment (if explicitly mentioned)
    const hostingMatch = matchFirst(
      sourceText,
      /\b(vercel|netlify|aws|shopify|wordpress|godaddy|namecheap|play\s+store|app\s+store|we\s+already\s+have\s+(?:a\s+)?(?:domain|hosting))\b/i
    );
    if (hostingMatch) {
      addConfirmed("hosting", {
        category: "hosting",
        label: `Hosting / Deployment: ${hostingMatch.text.trim()}`,
        quote: extractVerbatimContext(
          sourceText,
          hostingMatch.index,
          hostingMatch.text.length
        ),
        reason: "Explicit deployment info",
        explanation: "Client explicitly mentioned a hosting or deployment platform.",
      });
    }

    return confirmed;
  }

  /**
   * Detects vague or subjective wording that requires client clarification.
   * Preserves exact verbatim quotes from sourceText.
   */
  function detectVagueTerms(sourceText) {
    const vagueDictionary = [
      {
        key: "modern",
        regex: /\bmodern\b/i,
        category: "design",
        explanation:
          'The term "modern" is subjective and does not specify layout style, typography, or visual references.',
        question:
          'Could you share 2–3 examples of websites or apps whose "modern" look matches what you have in mind?',
      },
      {
        key: "professional",
        regex: /\bprofessional\b/i,
        category: "design",
        explanation:
          'The term "professional" does not define concrete design standards, tone, or brand guidelines.',
        question:
          'What visual style or brand references feel most "professional" for your audience?',
      },
      {
        key: "premium",
        regex: /\bpremium\b/i,
        category: "design",
        explanation:
          'The client has not defined the expected visual polish, typography, or design references for "premium".',
        question:
          'Could you share examples of websites or design styles you consider "premium"?',
      },
      {
        key: "attractive",
        regex: /\battractive\b/i,
        category: "design",
        explanation:
          '"Attractive" is a subjective aesthetic preference without specific color, layout, or inspiration direction.',
        question:
          'What visual style, color palette, or reference websites do you find attractive?',
      },
      {
        key: "user-friendly",
        regex: /\buser[- ]friendly\b/i,
        category: "functionality",
        explanation:
          '"User-friendly" does not specify concrete navigation flows, accessibility targets, or interaction requirements.',
        question:
          "Are there specific user journeys or usability priorities we should optimize for (for example, quick search, minimal steps, or accessibility)?",
      },
      {
        key: "simple",
        regex: /\bsimple\b/i,
        category: "scope",
        explanation:
          '"Simple" can refer to minimal visual styling, a small screen count, or limited features—exact scope boundaries are undefined.',
        question:
          'When you say "simple", do you mean a minimal visual design, a limited set of core features, or both?',
      },
      {
        key: "quickly",
        regex: /\bquickly\b/i,
        category: "deadline",
        explanation:
          '"Quickly" expresses urgency without providing a concrete target date or delivery milestone.',
        question:
          "What exact target launch date or timeframe are you aiming for?",
      },
      {
        key: "fast",
        regex: /\bfast\b/i,
        category: "deadline",
        explanation:
          '"Fast" is ambiguous—it may refer to an urgent delivery deadline or runtime/page-load performance.',
        question:
          'By "fast", do you mean a tight delivery deadline, high loading performance, or both—and what target date/metric do you expect?',
      },
      {
        key: "asap",
        regex: /\b(?:as\s+soon\s+as\s+possible|asap|soon)\b/i,
        category: "deadline",
        explanation:
          "Urgent phrasing without a calendar date leaves the actual delivery deadline undefined.",
        question:
          "What is your exact target delivery date or hard deadline?",
      },
      {
        key: "scalable",
        regex: /\bscalable\b/i,
        category: "architecture",
        explanation:
          '"Scalable" does not specify expected traffic, data volume, or future expansion plans.',
        question:
          "What growth in users, catalog size, or future features should the system be built to handle?",
      },
      {
        key: "affordable",
        regex: /\baffordable\b/i,
        category: "budget",
        explanation:
          '"Affordable" is subjective and does not establish an actual budget range.',
        question:
          "What specific budget range are you comfortable allocating to this project?",
      },
      {
        key: "reliable",
        regex: /\breliable\b/i,
        category: "hosting",
        explanation:
          '"Reliable" does not define uptime targets, backup frequency, or hosting SLA expectations.',
        question:
          "Do you have specific uptime, backup, or hosting reliability requirements?",
      },
      {
        key: "everything-necessary",
        regex: /\b(?:everything\s+necessary|all\s+necessary\s+features|standard\s+features)\b/i,
        category: "functionality",
        explanation:
          "Open-ended scope phrasing leaves required pages and features undefined.",
        question:
          "Which specific features and pages must be included in the initial launch?",
      },
    ];

    const unclear = [];
    const seen = new Set();

    vagueDictionary.forEach((entry) => {
      const m = matchFirst(sourceText, entry.regex);
      if (!m || seen.has(entry.key)) return;
      seen.add(entry.key);

      unclear.push({
        id: `unclear-${entry.key}`,
        term: m.text.trim(),
        category: entry.category,
        classification: "Unclear",
        label: `Unclear wording: "${m.text.trim()}"`,
        quote: extractVerbatimContext(sourceText, m.index, m.text.length),
        reason: `Vague term: "${m.text.trim()}"`,
        explanation: entry.explanation,
        question: entry.question,
      });
    });

    return unclear;
  }

  /**
   * Detects logical, structural, or timeline contradictions in client wording.
   */
  function detectContradictions(sourceText) {
    const contradictions = [];

    // 1. One-page website vs multiple separate pages
    const onePageMatch = matchFirst(
      sourceText,
      /\b(one-page|single-page|1-page)\b/i
    );
    const multiPageMatch = matchFirst(
      sourceText,
      /\b(separate\s+pages|multiple\s+pages|\b(?:two|three|four|five|six|seven|eight|nine|ten|[2-9]|\d{2,})\s+(?:separate\s+)?pages)\b/i
    );

    if (onePageMatch && multiPageMatch) {
      const q1 = extractVerbatimContext(
        sourceText,
        onePageMatch.index,
        onePageMatch.text.length
      );
      const q2 = extractVerbatimContext(
        sourceText,
        multiPageMatch.index,
        multiPageMatch.text.length
      );
      const combinedQuote = q1 === q2 ? q1 : `${q1} / ${q2}`;

      contradictions.push({
        id: "conflict-page-structure",
        topicKey: "conflict_page_structure",
        classification: "Conflict",
        label: "Single-page vs. multi-page structure",
        quote: combinedQuote,
        reason: "Structural contradiction",
        explanation: `The message requests a "${onePageMatch.text.trim()}" website while also asking for "${multiPageMatch.text.trim()}".`,
        question:
          "Should the site be built as a single scrolling page with sections, or as multiple separate pages?",
      });
    }

    // 2. Immediate deadline vs unprepared or delayed content
    const immediateDeadlineMatch = matchFirst(
      sourceText,
      /\b(tomorrow|today|within\s+24\s+hours|in\s+1\s+day)\b/i
    );
    const delayedContentMatch = matchFirst(
      sourceText,
      /\b((?:haven't|have\s+not|don't|do\s+not)\s+(?:prepared|have|ready)\s+(?:the\s+)?content|content\s+(?:next\s+week|next\s+month|later))\b/i
    );

    if (immediateDeadlineMatch && delayedContentMatch) {
      const q1 = extractVerbatimContext(
        sourceText,
        immediateDeadlineMatch.index,
        immediateDeadlineMatch.text.length
      );
      const q2 = extractVerbatimContext(
        sourceText,
        delayedContentMatch.index,
        delayedContentMatch.text.length
      );
      const combinedQuote = q1 === q2 ? q1 : `${q1} / ${q2}`;

      contradictions.push({
        id: "conflict-deadline-content",
        topicKey: "conflict_deadline_content",
        classification: "Conflict",
        label: "Immediate deadline vs. unprepared content",
        quote: combinedQuote,
        reason: "Schedule contradiction",
        explanation: `The request sets an immediate deadline ("${immediateDeadlineMatch.text.trim()}") while stating content is unavailable ("${delayedContentMatch.text.trim()}").`,
        question:
          "Since the content isn't prepared yet, should we adjust the deadline or launch initially with placeholder copy?",
      });
    }

    // 3. Conflicting content readiness statements
    const willProvideMatch = matchFirst(
      sourceText,
      /\b((?:i|we)\s+will\s+provide\s+(?:the\s+)?(?:content|copy|images))\b/i
    );
    if (willProvideMatch && delayedContentMatch) {
      const q1 = extractVerbatimContext(
        sourceText,
        willProvideMatch.index,
        willProvideMatch.text.length
      );
      const q2 = extractVerbatimContext(
        sourceText,
        delayedContentMatch.index,
        delayedContentMatch.text.length
      );
      if (q1 !== q2) {
        contradictions.push({
          id: "conflict-content-readiness",
          topicKey: "conflict_content_readiness",
          classification: "Conflict",
          label: "Conflicting content readiness",
          quote: `${q1} / ${q2}`,
          reason: "Content contradiction",
          explanation:
            "The message states both that you will provide the content and that content is not prepared/delayed.",
          question:
            "When will the finalized content and images be delivered so development isn't blocked?",
        });
      }
    }

    // 4. Conflicting numeric budgets in the same message
    const allBudgets = matchAll(
      sourceText,
      /(?:₹|\$|€|£)\s?\d[\d,]*(?:\.\d{1,2})?(?:\s*[kKmM])?/g
    );
    const uniqueBudgets = Array.from(
      new Set(allBudgets.map((b) => b.text.replace(/\s+/g, "").toLowerCase()))
    );
    if (uniqueBudgets.length > 1) {
      contradictions.push({
        id: "conflict-budget",
        topicKey: "conflict_budget",
        classification: "Conflict",
        label: "Multiple conflicting budget figures",
        quote: `${allBudgets[0].text} / ${allBudgets[1].text}`,
        reason: "Budget contradiction",
        explanation: "More than one distinct budget amount appears in the request.",
        question: "Which stated budget figure should we treat as the approved project cap?",
      });
    }

    return contradictions;
  }

  /**
   * Identifies genuinely absent, relevant project categories.
   * Rule: Never mark a category Missing if it is Confirmed OR classified as Unclear.
   */
  function identifyMissingInformation(sourceText, confirmed, unclear) {
    const missing = [];
    const confirmedCategories = new Set(confirmed.map((c) => c.category));
    const unclearCategories = new Set(unclear.map((u) => u.category));
    const projectItem = confirmed.find((c) => c.category === "project_type");
    const projectType = projectItem ? projectItem.projectType : "general";

    const hasCart = confirmed.some((c) => c.id === "confirmed-feat_cart");
    const hasPayment = confirmed.some((c) => c.id === "confirmed-feat_payment");
    const hasReservationsPage = confirmed.some((c) =>
      c.id.includes("reservations")
    );
    const hasBookingFeature = confirmed.some(
      (c) => c.id === "confirmed-feat_booking"
    );

    function addMissing(key, topicKey, label, reason, explanation, question) {
      missing.push({
        id: `missing-${key}`,
        topicKey,
        classification: "Missing",
        label,
        quote: "No wording provided in client message.",
        reason,
        explanation,
        question,
      });
    }

    // 1. Project type
    if (!confirmedCategories.has("project_type")) {
      addMissing(
        "project_type",
        "project_type",
        "Project type",
        "Absent specification",
        "The message does not state whether this is a website, mobile app, web app, or another deliverable.",
        "What type of product are we building (e.g., marketing website, e-commerce store, or mobile app)?"
      );
    }

    // 2. Target audience (skip if explicitly stated or if personal portfolio makes it secondary only? Actually check cleanly)
    if (!confirmedCategories.has("audience")) {
      addMissing(
        "audience",
        "audience",
        "Target audience",
        "Absent audience context",
        "No information was provided about the primary users, customers, or audience segment.",
        "Who is the primary target audience or customer group for this project?"
      );
    }

    // 3. Required pages or screens
    if (!confirmedCategories.has("pages")) {
      if (projectType === "mobile_app") {
        addMissing(
          "screens",
          "pages_screens",
          "Required screens",
          "Absent screen list",
          "Features were mentioned, but the specific app screens and navigation flow are not listed.",
          "Which specific screens should the app include (e.g., onboarding, dashboard, workout log, progress charts, settings)?"
        );
      } else {
        addMissing(
          "pages",
          "pages_screens",
          "Required pages or sections",
          "Absent page scope",
          "The client did not list which pages or sections are required.",
          "Which pages or sections do you need on the website (e.g., Home, About, Products/Services, Contact)?"
        );
      }
    }

    // 4. Required functionality (or specific omitted checkout/reservation mechanics)
    if (hasCart && !hasPayment) {
      addMissing(
        "payment_checkout",
        "payment_checkout",
        "Payment & checkout integration",
        "Unconfirmed capability",
        "A shopping cart was requested, but online payment gateways, checkout rules, and order handling were not specified.",
        "Do you need online payment gateway integration at checkout (e.g., UPI, cards, Razorpay, Stripe), or only cart/inquiry submission?"
      );
    } else if (hasReservationsPage && !hasBookingFeature) {
      addMissing(
        "reservations_flow",
        "reservations_flow",
        "Reservations functionality",
        "Absent feature detail",
        "A reservations page was requested, but the booking mechanism (form, live table availability, or third-party widget) is not stated.",
        "How should table reservations work—a simple request form, an embedded third-party tool, or real-time table booking?"
      );
    } else if (
      !confirmedCategories.has("functionality") &&
      !unclearCategories.has("functionality")
    ) {
      addMissing(
        "functionality",
        "functionality",
        "Required functionality",
        "Absent functional scope",
        "No interactive features, forms, accounts, or integrations were specified.",
        "What key actions or features do users need (such as forms, search, accounts, or third-party integrations)?"
      );
    }

    // Mobile app data/account requirements (relevant when building a mobile app)
    if (
      projectType === "mobile_app" &&
      !confirmed.some((c) => c.id === "confirmed-feat_auth")
    ) {
      addMissing(
        "data_sync",
        "data_sync",
        "Data storage & user accounts",
        "Absent technical constraint",
        "It is not specified whether user data should be stored locally on the device or synced to a cloud backend with user accounts.",
        "Should user data stay stored locally on the phone, or do you need user login and cloud backup?"
      );
    }

    // 5. Platform (only mark missing if no platform/mobile compatibility was confirmed)
    if (!confirmedCategories.has("platform") && projectType !== "mobile_app") {
      addMissing(
        "platform",
        "platform",
        "Platform & device support",
        "Absent device scope",
        "Mobile responsiveness and desktop/browser expectations were not mentioned.",
        "Should the site be optimized primarily for mobile visitors, desktop, or both equally?"
      );
    }

    // 6. Design references (skip if design was already Confirmed OR flagged as Unclear)
    if (
      !confirmedCategories.has("design") &&
      !unclearCategories.has("design")
    ) {
      addMissing(
        "design",
        "design_style",
        "Design references",
        "Absent visual direction",
        "No brand guidelines, color palette, or visual reference links were provided.",
        "Do you have brand colors, a logo, or 2–3 reference examples showing the visual style you prefer?"
      );
    }

    // 7. Content and assets
    if (!confirmedCategories.has("content")) {
      addMissing(
        "content",
        "content_assets",
        "Content and assets",
        "Absent asset plan",
        "It is unclear who will supply the copy, photography, product data, or branding assets.",
        "Will you provide the text copy, images, and branding assets, or do you need help creating them?"
      );
    }

    // 8. Budget (skip if Confirmed OR flagged as Unclear)
    if (
      !confirmedCategories.has("budget") &&
      !unclearCategories.has("budget")
    ) {
      addMissing(
        "budget",
        "budget",
        "Budget",
        "Absent budget constraint",
        "No budget figure or target range was included in the request.",
        "What budget range have you allocated for this project?"
      );
    }

    // 9. Deadline (skip if Confirmed OR flagged as Unclear)
    if (
      !confirmedCategories.has("deadline") &&
      !unclearCategories.has("deadline")
    ) {
      addMissing(
        "deadline",
        "deadline",
        "Deadline",
        "Absent timeline",
        "No target launch date or delivery timeframe was provided.",
        "Do you have a target launch date or preferred timeline for completion?"
      );
    }

    // 10. Hosting and deployment
    if (
      !confirmedCategories.has("hosting") &&
      !unclearCategories.has("hosting")
    ) {
      if (projectType === "mobile_app") {
        addMissing(
          "deployment",
          "hosting_deployment",
          "App store deployment",
          "Absent release details",
          "App distribution and Google Play Store publishing expectations were not mentioned.",
          "Do you already have a Google Play developer account, and do you need assistance publishing the app?"
        );
      } else {
        addMissing(
          "hosting",
          "hosting_deployment",
          "Hosting and deployment",
          "Absent infrastructure info",
          "Domain ownership and web hosting preferences were not specified.",
          "Do you already have a domain name and web hosting set up, or should deployment be included?"
        );
      }
    }

    return missing;
  }

  /**
   * Generates a tailored, actionable deliverables checklist based on the actual request.
   */
  function generateDeliverables(confirmed, unclear, missing, contradictions) {
    const deliverables = [];
    const seen = new Set();

    function addTask(text) {
      const normalized = text.trim();
      if (!normalized || seen.has(normalized.toLowerCase())) return;
      seen.add(normalized.toLowerCase());
      deliverables.push(normalized);
    }

    const projectItem = confirmed.find((c) => c.category === "project_type");
    const projectType = projectItem ? projectItem.projectType : "general";

    // Contradiction resolution tasks first
    contradictions.forEach((c) => {
      if (c.id === "conflict-page-structure") {
        addTask("Resolve single-page vs. multi-page navigation structure with client");
      } else if (c.id === "conflict-deadline-content") {
        addTask("Align delivery deadline with actual content preparation schedule");
      } else {
        addTask(`Resolve potential conflict: ${c.label}`);
      }
    });

    // Project-type tailored core deliverables
    if (projectType === "mobile_app") {
      addTask("Confirm target platform scope and supported OS versions");
      addTask("Map required application screens and user navigation flow");
      if (confirmed.some((c) => c.id === "confirmed-feat_workout_tracking")) {
        addTask("Define workout tracking inputs, metrics, and progress report views");
      } else {
        addTask("Confirm core application functionality and user flows");
      }
      addTask("Define local vs. cloud data storage and account requirements");
      addTask("Confirm app store publishing and distribution expectations");
    } else if (projectType === "ecommerce") {
      addTask("Confirm store pages and product catalog structure");
      addTask("Confirm shopping cart rules and payment/checkout requirements");
      addTask("Collect product photography, pricing, and descriptions");
      addTask("Confirm mobile responsiveness and storefront design references");
      addTask("Confirm domain, e-commerce hosting, and deployment setup");
    } else if (projectType === "restaurant") {
      addTask("Confirm restaurant site structure, menu format, and gallery assets");
      addTask("Clarify reservations workflow (form, booking tool, or phone/email)");
      addTask("Gather menu items, food photography, and opening hours");
      addTask("Confirm domain and web hosting setup");
    } else if (projectType === "portfolio") {
      addTask("Confirm section order and case study / project layout details");
      addTask("Review black-and-white / visual theme preferences and typography");
      addTask("Confirm contact form fields and notification email routing");
      addTask("Collect client-provided images, project write-ups, and copy");
      addTask("Confirm target launch timeline, domain, and hosting");
    } else {
      addTask("Confirm required pages and site navigation structure");
      addTask("Confirm visual design references and brand assets");
      addTask("Collect website copy, imagery, and logo files");
      addTask("Confirm required interactive functionality and device support");
      addTask("Confirm domain, hosting, and deployment responsibilities");
    }

    // Add targeted tasks for unclear items if not already covered
    if (unclear.some((u) => u.category === "deadline")) {
      addTask("Lock in a concrete target launch date with client");
    }
    if (missing.some((m) => m.topicKey === "budget")) {
      addTask("Confirm approved project budget range before scoping");
    }

    return deliverables;
  }

  /**
   * Generates deduplicated, client-friendly clarification questions
   * prioritized by contradictions -> unclear wording -> missing info.
   */
  function generateClientQuestions(unclear, missing, contradictions) {
    const questions = [];
    const seenTopics = new Set();
    const seenQuestions = new Set();

    function addQuestion(topicKey, text) {
      if (!text) return;
      const clean = text.trim();
      const norm = clean.toLowerCase();
      if (topicKey && seenTopics.has(topicKey)) return;
      if (seenQuestions.has(norm)) return;

      if (topicKey) seenTopics.add(topicKey);
      seenQuestions.add(norm);
      questions.push(clean);
    }

    // 1. Contradictions first
    contradictions.forEach((c) => addQuestion(c.topicKey, c.question));

    // 2. Unclear terms (grouped by topic so multiple vague style words ask one crisp design question if appropriate, or distinct ones cleanly)
    unclear.forEach((u) => {
      // Allow distinct unclear questions unless exact same topic already has an identical question
      const topic = u.category === "design" ? "design_style" : u.category;
      addQuestion(topic, u.question);
    });

    // 3. Missing items (won't duplicate topics already covered by Unclear)
    missing.forEach((m) => addQuestion(m.topicKey, m.question));

    return questions;
  }

  /**
   * Generates a structured, plain-text editable project brief.
   */
  function generateProjectBrief(analysis) {
    const lines = [];
    const projectItem = analysis.confirmed.find(
      (c) => c.category === "project_type"
    );
    const domainItem = analysis.confirmed.find((c) => c.category === "domain");
    const platformItems = analysis.confirmed.filter(
      (c) => c.category === "platform"
    );

    lines.push("PROJECT BRIEF — BRIDY");
    lines.push("========================================");
    lines.push("");

    // 1. Project Overview
    lines.push("1. PROJECT OVERVIEW");
    const overviewParts = [];
    if (projectItem) {
      overviewParts.push(`Project Type: ${projectItem.label}`);
    } else {
      overviewParts.push("Project Type: Not explicitly specified");
    }
    if (domainItem) {
      overviewParts.push(`Business / Domain: ${domainItem.label}`);
    }
    if (platformItems.length > 0) {
      overviewParts.push(
        `Platform: ${platformItems.map((p) => p.label).join(", ")}`
      );
    }
    overviewParts.forEach((p) => lines.push(`- ${p}`));
    lines.push("");

    // 2. Confirmed Requirements
    lines.push("2. CONFIRMED REQUIREMENTS");
    if (analysis.confirmed.length === 0) {
      lines.push("- No explicit technical or scope requirements confirmed yet.");
    } else {
      analysis.confirmed.forEach((item) => {
        lines.push(`- ${item.label} (Source: "${item.quote}")`);
      });
    }
    lines.push("");

    // 3. Unclear Requirements
    lines.push("3. UNCLEAR REQUIREMENTS (NEEDS CLARIFICATION)");
    if (analysis.unclear.length === 0) {
      lines.push("- No vague or ambiguous phrases flagged.");
    } else {
      analysis.unclear.forEach((item) => {
        lines.push(`- "${item.term}" — ${item.explanation}`);
        lines.push(`  Source: "${item.quote}"`);
      });
    }
    lines.push("");

    // 4. Missing Information
    lines.push("4. MISSING INFORMATION");
    if (analysis.missing.length === 0) {
      lines.push("- No major missing project categories detected.");
    } else {
      analysis.missing.forEach((item) => {
        lines.push(`- ${item.label}: ${item.explanation}`);
      });
    }
    lines.push("");

    // 5. Potential Conflicts
    lines.push("5. POTENTIAL CONFLICTS");
    if (analysis.contradictions.length === 0) {
      lines.push("- None detected.");
    } else {
      analysis.contradictions.forEach((item) => {
        lines.push(`- ${item.label}: ${item.explanation}`);
        lines.push(`  Source: "${item.quote}"`);
      });
    }
    lines.push("");

    // 6. Deliverables Checklist
    lines.push("6. DELIVERABLES CHECKLIST");
    analysis.deliverables.forEach((task) => {
      lines.push(`[ ] ${task}`);
    });
    lines.push("");

    // 7. Client Clarification Questions
    lines.push("7. CLIENT CLARIFICATION QUESTIONS");
    if (analysis.questions.length === 0) {
      lines.push("1. No open clarification questions.");
    } else {
      analysis.questions.forEach((q, idx) => {
        lines.push(`${idx + 1}. ${q}`);
      });
    }

    return lines.join("\n");
  }

  /**
   * Main analysis orchestrator. Runs 100% locally in Vanilla JavaScript.
   */
  function analyzeRequest(rawText) {
    const sourceText = typeof rawText === "string" ? rawText.trim() : "";

    const confirmed = extractConfirmed(sourceText);
    const unclear = detectVagueTerms(sourceText);
    const contradictions = detectContradictions(sourceText);
    const missing = identifyMissingInformation(
      sourceText,
      confirmed,
      unclear,
      contradictions
    );
    const deliverables = generateDeliverables(
      confirmed,
      unclear,
      missing,
      contradictions
    );
    const questions = generateClientQuestions(
      unclear,
      missing,
      contradictions
    );

    const analysis = {
      originalText: sourceText,
      isShortInput: sourceText.split(/\s+/).filter(Boolean).length < 4,
      confirmed,
      unclear,
      missing,
      contradictions,
      deliverables,
      questions,
      brief: "",
    };

    analysis.brief = generateProjectBrief(analysis);
    return analysis;
  }

  // Expose pure engine for debugging or unit testing
  if (typeof window !== "undefined") {
    window.BridyEngine = {
      analyzeRequest,
      extractConfirmed,
      detectVagueTerms,
      identifyMissingInformation,
      detectContradictions,
      generateDeliverables,
      generateClientQuestions,
      generateProjectBrief,
    };
  }

  // Allow Node.js testing without DOM if required
  if (typeof module !== "undefined" && module.exports) {
    module.exports = {
      analyzeRequest,
      extractConfirmed,
      detectVagueTerms,
      identifyMissingInformation,
      detectContradictions,
      generateDeliverables,
      generateClientQuestions,
      generateProjectBrief,
    };
  }

  if (typeof document === "undefined") {
    return;
  }

  // ===========================================================================
  // PART 2: FRONTEND CONTROLLER & UI RENDERING
  // ===========================================================================

  const dom = {
    header: document.querySelector(".site-header"),
    navToggle: document.getElementById("nav-toggle"),
    primaryNav: document.getElementById("primary-nav"),

    requestInput: document.getElementById("client-request-input"),
    charCounter: document.getElementById("char-counter"),
    inputError: document.getElementById("input-error"),
    clearBtn: document.getElementById("clear-btn"),
    analyzeBtn: document.getElementById("analyze-btn"),
    analyzeLabel: document.querySelector("#analyze-btn .btn-label"),

    resultsWorkspace: document.getElementById("results-workspace"),
    summaryBannerTitle: document.getElementById("summary-banner-title"),
    summaryBannerText: document.getElementById("summary-banner-text"),

    confirmedList: document.getElementById("confirmed-list"),
    unclearList: document.getElementById("unclear-list"),
    missingList: document.getElementById("missing-list"),
    conflictsRow: document.getElementById("conflicts-row"),
    conflictsList: document.getElementById("conflicts-list"),

    deliverablesList: document.getElementById("deliverables-list"),
    deliverablesProgressText: document.getElementById("deliverables-progress-text"),
    deliverablesProgressBar: document.getElementById("deliverables-progressbar"),
    deliverablesProgressFill: document.getElementById("deliverables-progress-fill"),
    addDeliverableForm: document.getElementById("add-deliverable-form"),
    newDeliverableInput: document.getElementById("new-deliverable-input"),

    questionsList: document.getElementById("questions-list"),

    briefEditor: document.getElementById("brief-editor"),
    briefWordCount: document.getElementById("brief-word-count"),
    copyBriefBtn: document.getElementById("copy-brief-btn"),
    downloadBriefBtn: document.getElementById("download-brief-btn"),
    editorFeedback: document.getElementById("editor-feedback"),
  };

  let isAnalyzing = false;
  let feedbackTimeout = null;

  // ---------------------------------------------------------------------------
  // Navigation & Smooth Scrolling
  // ---------------------------------------------------------------------------
  function setMobileNavOpen(open) {
    dom.primaryNav.classList.toggle("is-open", open);
    dom.navToggle.setAttribute("aria-expanded", String(open));
  }

  function setupNavigation() {
    if (dom.navToggle && dom.primaryNav) {
      dom.navToggle.addEventListener("click", () => {
        const currentlyOpen = dom.primaryNav.classList.contains("is-open");
        setMobileNavOpen(!currentlyOpen);
      });

      document.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && dom.primaryNav.classList.contains("is-open")) {
          setMobileNavOpen(false);
          dom.navToggle.focus();
        }
      });
    }

    const anchorLinks = document.querySelectorAll('a[href^="#"]');
    anchorLinks.forEach((link) => {
      link.addEventListener("click", (event) => {
        const href = link.getAttribute("href");
        if (!href || href === "#") return;

        const target = document.querySelector(href);
        if (!target) return;

        event.preventDefault();
        setMobileNavOpen(false);

        const headerHeight = dom.header ? dom.header.offsetHeight : 0;
        const targetTop =
          target.getBoundingClientRect().top + window.scrollY - headerHeight - 16;

        window.scrollTo({
          top: Math.max(0, targetTop),
          behavior: "smooth",
        });

        if (href === "#workspace") {
          window.setTimeout(() => {
            dom.requestInput.focus({ preventScroll: true });
          }, 350);
        }
      });
    });
  }

  // ---------------------------------------------------------------------------
  // Input Workspace Handlers
  // ---------------------------------------------------------------------------
  function updateCharCounter() {
    const count = dom.requestInput.value.length;
    dom.charCounter.textContent = `${count} ${count === 1 ? "character" : "characters"}`;
  }

  function showInputError(message) {
    dom.inputError.textContent = message;
    dom.inputError.hidden = false;
    dom.requestInput.classList.add("is-invalid");
    dom.requestInput.setAttribute("aria-invalid", "true");
  }

  function clearInputError() {
    dom.inputError.hidden = true;
    dom.requestInput.classList.remove("is-invalid");
    dom.requestInput.removeAttribute("aria-invalid");
  }

  function handleClearInput() {
    dom.requestInput.value = "";
    clearInputError();
    updateCharCounter();
    dom.requestInput.focus();
  }

  function setLoadingState(loading) {
    isAnalyzing = loading;
    dom.analyzeBtn.disabled = loading;
    dom.clearBtn.disabled = loading;
    dom.analyzeBtn.classList.toggle("is-loading", loading);
    dom.analyzeLabel.textContent = loading ? "Analyzing..." : "Analyze request";
  }

  function handleAnalyzeRequest() {
    if (isAnalyzing) return;

    const rawInput = dom.requestInput.value;
    if (!rawInput.trim()) {
      showInputError("Please paste a client message before running an analysis.");
      dom.requestInput.focus();
      return;
    }

    clearInputError();
    setLoadingState(true);

    window.setTimeout(() => {
      try {
        const analysis = analyzeRequest(rawInput);
        renderResults(analysis);
      } finally {
        setLoadingState(false);
      }

      const headerHeight = dom.header ? dom.header.offsetHeight : 0;
      const top =
        dom.resultsWorkspace.getBoundingClientRect().top +
        window.scrollY -
        headerHeight -
        16;
      window.scrollTo({
        top: Math.max(0, top),
        behavior: "smooth",
      });
    }, 320);
  }

  // ---------------------------------------------------------------------------
  // UI Rendering Functions
  // ---------------------------------------------------------------------------
  function renderSummaryBanner(analysis) {
    const counts = [
      `${analysis.confirmed.length} confirmed`,
      `${analysis.unclear.length} unclear`,
      `${analysis.missing.length} missing`,
    ];
    if (analysis.contradictions.length > 0) {
      counts.push(
        `${analysis.contradictions.length} ${
          analysis.contradictions.length === 1 ? "conflict" : "conflicts"
        }`
      );
    }

    if (analysis.contradictions.length > 0) {
      dom.summaryBannerTitle.textContent =
        "Analysis complete — potential conflicts detected";
      dom.summaryBannerText.textContent = `Extracted ${counts.join(
        ", "
      )}. Review the conflict flags before committing to scope or timeline.`;
    } else if (analysis.isShortInput) {
      dom.summaryBannerTitle.textContent =
        "Analysis complete — very short input";
      dom.summaryBannerText.textContent = `Limited detail found (${counts.join(
        ", "
      )}). Use the clarification questions below to gather full project scope.`;
    } else {
      dom.summaryBannerTitle.textContent = "Analysis complete";
      dom.summaryBannerText.textContent = `Separated your client message into ${counts.join(
        ", "
      )} based strictly on the provided wording.`;
    }
  }

  function renderAuditCategory(
    container,
    items,
    categoryLabel,
    reasonVariantClass,
    emptyMessage
  ) {
    container.innerHTML = "";

    if (!Array.isArray(items) || items.length === 0) {
      const empty = document.createElement("div");
      empty.className = "audit-placeholder-entry";
      const p = document.createElement("p");
      p.className = "entry-explanation";
      p.textContent = emptyMessage;
      empty.appendChild(p);
      container.appendChild(empty);
      return;
    }

    items.forEach((item) => {
      const card = document.createElement("div");
      card.className = "audit-entry";

      const meta = document.createElement("div");
      meta.className = "entry-meta";

      const tag = document.createElement("span");
      tag.className = "entry-tag";
      tag.textContent = item.label || categoryLabel;

      const reasonPill = document.createElement("span");
      reasonPill.className = `entry-reason-pill ${reasonVariantClass}`.trim();
      reasonPill.textContent = item.reason || categoryLabel;

      meta.appendChild(tag);
      meta.appendChild(reasonPill);
      card.appendChild(meta);

      if (item.quote && item.classification !== "Missing") {
        const quote = document.createElement("blockquote");
        quote.className = "entry-quote";
        quote.textContent = `"${item.quote}"`;
        card.appendChild(quote);
      }

      if (item.explanation) {
        const explanation = document.createElement("p");
        explanation.className = "entry-explanation";
        explanation.textContent = item.explanation;
        card.appendChild(explanation);
      }

      if (
        item.question &&
        (item.classification === "Unclear" || item.classification === "Conflict")
      ) {
        const questionLine = document.createElement("p");
        questionLine.className = "entry-question";
        const strong = document.createElement("strong");
        strong.textContent = "Ask client: ";
        questionLine.appendChild(strong);
        questionLine.appendChild(document.createTextNode(item.question));
        card.appendChild(questionLine);
      }

      container.appendChild(card);
    });
  }

  function createDeliverableItem(text, checked = false) {
    const li = document.createElement("li");
    li.className = "deliverable-item";
    if (checked) li.classList.add("is-complete");

    const label = document.createElement("label");
    label.className = "check-control";

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.className = "check-input";
    checkbox.setAttribute("data-deliverable", "");
    checkbox.checked = checked;

    const customBox = document.createElement("span");
    customBox.className = "check-box";
    customBox.setAttribute("aria-hidden", "true");

    label.appendChild(checkbox);
    label.appendChild(customBox);

    const textInput = document.createElement("input");
    textInput.type = "text";
    textInput.className = "deliverable-input";
    textInput.value = text;
    textInput.setAttribute("aria-label", "Deliverable description");

    const stateBadge = document.createElement("span");
    stateBadge.className = "deliverable-state";
    stateBadge.setAttribute("aria-live", "polite");
    stateBadge.textContent = checked ? "Done" : "Pending";

    li.appendChild(label);
    li.appendChild(textInput);
    li.appendChild(stateBadge);

    return li;
  }

  function updateDeliverablesProgress() {
    const items = dom.deliverablesList.querySelectorAll(".deliverable-item");
    const total = items.length;
    let completed = 0;

    items.forEach((item) => {
      const checkbox = item.querySelector('input[type="checkbox"]');
      const stateBadge = item.querySelector(".deliverable-state");
      const isDone = Boolean(checkbox && checkbox.checked);

      item.classList.toggle("is-complete", isDone);
      if (stateBadge) {
        stateBadge.textContent = isDone ? "Done" : "Pending";
      }
      if (isDone) completed += 1;
    });

    const percent = total > 0 ? Math.round((completed / total) * 100) : 0;
    dom.deliverablesProgressText.textContent = `${completed} of ${total} done`;
    dom.deliverablesProgressFill.style.width = `${percent}%`;
    dom.deliverablesProgressBar.setAttribute("aria-valuenow", String(percent));
  }

  function handleAddDeliverable(event) {
    event.preventDefault();
    const text = dom.newDeliverableInput.value.trim();
    if (!text) {
      dom.newDeliverableInput.focus();
      return;
    }

    const newItem = createDeliverableItem(text, false);
    dom.deliverablesList.appendChild(newItem);
    dom.newDeliverableInput.value = "";
    updateDeliverablesProgress();
  }

  function renderDeliverables(items) {
    dom.deliverablesList.innerHTML = "";

    if (Array.isArray(items)) {
      items.forEach((entry) => {
        const text = typeof entry === "string" ? entry : entry.text || "";
        const done = typeof entry === "object" && Boolean(entry.done);
        if (text) {
          dom.deliverablesList.appendChild(createDeliverableItem(text, done));
        }
      });
    }

    updateDeliverablesProgress();
  }

  function renderQuestions(questions) {
    dom.questionsList.innerHTML = "";

    if (!Array.isArray(questions) || questions.length === 0) {
      const li = document.createElement("li");
      li.className = "question-placeholder";
      li.textContent = "No open clarification questions detected.";
      dom.questionsList.appendChild(li);
      return;
    }

    questions.forEach((questionText) => {
      const li = document.createElement("li");
      li.textContent = questionText;
      dom.questionsList.appendChild(li);
    });
  }

  function renderResults(analysis) {
    renderSummaryBanner(analysis);

    renderAuditCategory(
      dom.confirmedList,
      analysis.confirmed,
      "Confirmed",
      "",
      "No explicit requirements could be confirmed from the wording provided."
    );

    renderAuditCategory(
      dom.unclearList,
      analysis.unclear,
      "Unclear",
      "entry-reason-unclear",
      "No vague or subjective terms detected."
    );

    renderAuditCategory(
      dom.missingList,
      analysis.missing,
      "Missing",
      "entry-reason-missing",
      "No major project categories are missing from the request."
    );

    if (analysis.contradictions && analysis.contradictions.length > 0) {
      dom.conflictsRow.hidden = false;
      renderAuditCategory(
        dom.conflictsList,
        analysis.contradictions,
        "Conflict",
        "entry-reason-conflict",
        ""
      );
    } else {
      dom.conflictsRow.hidden = true;
      dom.conflictsList.innerHTML = "";
    }

    renderDeliverables(analysis.deliverables);
    renderQuestions(analysis.questions);

    dom.briefEditor.value = analysis.brief || "";
    updateBriefWordCount();

    dom.resultsWorkspace.hidden = false;
  }

  // ---------------------------------------------------------------------------
  // Final Brief Document Editor Actions
  // ---------------------------------------------------------------------------
  function updateBriefWordCount() {
    const text = dom.briefEditor.value.trim();
    const words = text ? text.split(/\s+/).length : 0;
    dom.briefWordCount.textContent = `${words} ${words === 1 ? "word" : "words"}`;
  }

  function showEditorFeedback(message, isWarning = false) {
    if (feedbackTimeout) {
      window.clearTimeout(feedbackTimeout);
    }

    dom.editorFeedback.textContent = message;
    dom.editorFeedback.classList.toggle("is-warning", isWarning);

    feedbackTimeout = window.setTimeout(() => {
      dom.editorFeedback.textContent = "";
      dom.editorFeedback.classList.remove("is-warning");
    }, 3000);
  }

  async function handleCopyBrief() {
    const content = dom.briefEditor.value;

    if (!content.trim()) {
      showEditorFeedback("Nothing to copy yet — add brief text first.", true);
      dom.briefEditor.focus();
      return;
    }

    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(content);
      } else {
        dom.briefEditor.select();
        document.execCommand("copy");
        window.getSelection()?.removeAllRanges();
      }
      showEditorFeedback("Brief copied to clipboard.");
    } catch {
      showEditorFeedback("Could not access clipboard. Please copy manually.", true);
    }
  }

  function handleDownloadBrief() {
    const content = dom.briefEditor.value;

    if (!content.trim()) {
      showEditorFeedback("Nothing to download yet — add brief text first.", true);
      dom.briefEditor.focus();
      return;
    }

    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = "bridy-project-brief.txt";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    showEditorFeedback("Downloaded bridy-project-brief.txt.");
  }

  // Expose public UI namespace
  window.BridyApp = {
    analyzeAndRender(text) {
      const analysis = analyzeRequest(text);
      renderResults(analysis);
      return analysis;
    },
    renderResults,
  };

  // ---------------------------------------------------------------------------
  // Initialization
  // ---------------------------------------------------------------------------
  function init() {
    setupNavigation();

    dom.requestInput.addEventListener("input", () => {
      updateCharCounter();
      if (dom.requestInput.value.trim()) {
        clearInputError();
      }
    });

    dom.clearBtn.addEventListener("click", handleClearInput);
    dom.analyzeBtn.addEventListener("click", handleAnalyzeRequest);

    dom.deliverablesList.addEventListener("change", (event) => {
      if (event.target.matches('input[type="checkbox"]')) {
        updateDeliverablesProgress();
      }
    });

    dom.addDeliverableForm.addEventListener("submit", handleAddDeliverable);

    dom.briefEditor.addEventListener("input", updateBriefWordCount);
    dom.copyBriefBtn.addEventListener("click", handleCopyBrief);
    dom.downloadBriefBtn.addEventListener("click", handleDownloadBrief);

    updateCharCounter();
    updateDeliverablesProgress();
    updateBriefWordCount();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
