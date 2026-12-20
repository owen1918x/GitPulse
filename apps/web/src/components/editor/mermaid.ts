import DOMPurify from 'dompurify';

let sequence = 0;

export async function renderMermaid(code: string, dark: boolean) {
  const mermaid = (await import('mermaid')).default;
  // HTML labels live in <foreignObject>, which the SVG sanitizer strips together with the node text.
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    htmlLabels: false,
    flowchart: { htmlLabels: false },
    theme: dark ? 'dark' : 'default',
  });
  const { svg } = await mermaid.render(`gp-mermaid-${++sequence}`, code);
  return DOMPurify.sanitize(svg, { USE_PROFILES: { svg: true, svgFilters: true } });
}
