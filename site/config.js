// OmniChat GitHub Pages configuration (brief2motion dust engine)
export const cfg = {
  colors: {
    paper: '#f4efe6',
    'paper-2': '#fffaf2',
    ink: '#1d1b18',
    accent: '#5b21b6',
  },

  assemble: {
    targets: [
      { type: 'text', text: 'OmniChat', fill: 0.52 },
    ],
    offsetX: 0.16,
    offsetY: 0.14,
    assembleOnLoad: true,
    points: { desktop: 60000, mobile: 25000 },
    seed: 7,
    seconds: 3.0,
  },
  flight: {
    trigger: 'scroll',
    at: 0.45,
    duration: 1.2,
    section: '#hero',
    path: 'M -60 470 C 220 380, 380 120, 620 200 S 900 420, 1080 90',
  },
  scroll: { length: 240 },

  page: {
    brand: 'OmniChat',
    title: 'OmniChat · Embedded AI sidebar & agent workspace for Obsidian',
    description: 'Embed ChatGPT, Claude, Gemini, Grok, DeepSeek, and local agents inside your Obsidian sidebar. Inject vault notes as context and save responses directly to your vault.',
    nav: {
      links: [
        { label: 'Features', href: '#story' },
        { label: 'Details', href: '#details' },
        { label: 'Changelog', href: 'changelog.html' },
        { label: 'Privacy', href: 'privacy.html' },
      ],
      cta: { label: 'GitHub', href: 'https://github.com/THANSHEER/obsidian-omnichat' },
    },
    hero: {
      kicker: 'Obsidian Plugin · v1.8.4',
      headline: 'Every AI, inside your vault.',
      subline: 'Embed ChatGPT, Claude, Gemini, Grok, DeepSeek, or local agents in a side-by-side Obsidian workspace. Send notes as context and save answers back to Markdown.',
      ctas: [
        { label: 'View Releases', href: 'https://github.com/THANSHEER/obsidian-omnichat/releases' },
        { label: 'Report an Issue', href: 'https://github.com/THANSHEER/obsidian-omnichat/issues/new' },
      ],
      alt: 'Particles forming the word OmniChat',
    },
    chaptersId: 'story',
    chapters: [
      {
        kicker: 'Embedded Sidebar',
        title: 'Switch services without leaving your notes.',
        body: 'Keep ChatGPT, Claude, Gemini, Grok, DeepSeek, Perplexity, Copilot, Kimi, or custom URLs docked right beside your editor. Open a split panel to compare two models at once.',
        colour: '#5b21b6',
      },
      {
        kicker: 'Vault Context',
        title: 'Send notes in. Save answers out.',
        body: 'Attach active notes, folders, or selected text with one click, stripping frontmatter automatically. Capture responses back into a new note, an existing file, or right at your cursor.',
        colour: '#0f766e',
      },
      {
        kicker: 'Agent & CLI Mode',
        title: 'Run local CLIs and direct APIs natively.',
        body: 'Talk to Claude Code, Codex, Gemini CLI, Ollama, or direct Anthropic and OpenAI endpoints in a native chat UI with persistent session history and vault grounding.',
        colour: '#b45309',
      },
    ],
    details: {
      id: 'details',
      kicker: 'By design',
      title: 'Built for local-first workflows',
      items: [
        { value: '10+ Services', label: 'Built-in web AI & local Ollama support' },
        { value: 'Zero Telemetry', label: 'No backend proxy, no analytics, no tracking' },
        { value: 'Split View', label: 'Run two AI panels side-by-side in Obsidian' },
        { value: 'MIT Licensed', label: 'Open source on GitHub with community i18n' },
      ],
    },
    process: {
      id: 'process',
      kicker: 'Get started',
      title: 'Three steps in Obsidian',
      steps: [
        { title: 'Install OmniChat', body: 'Add OmniChat from Obsidian Community Plugins or download the latest release from GitHub.' },
        { title: 'Sign in or connect locally', body: 'Log in to your preferred web AI inside the persistent Electron session, or point to Ollama / local CLIs.' },
        { title: 'Chat with your vault', body: 'Attach notes or selections as context, run prompt templates, and save AI output straight to Markdown.' },
      ],
    },
    cta: {
      id: 'start',
      kicker: 'Open Source',
      title: 'Explore releases, changelog, or file an issue.',
      body: 'Bug reports and feature requests are tracked directly on GitHub Issues.',
      button: { label: 'Open a GitHub Issue', href: 'https://github.com/THANSHEER/obsidian-omnichat/issues/new' },
    },
    footer: {
      text: 'MIT License · Maintained on GitHub · Privacy Policy (privacy.html) · Changelog (changelog.html)',
      credit: '',
    },
  },
};
