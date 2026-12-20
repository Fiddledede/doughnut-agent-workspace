// ---------- drawers ----------
function buildPack() {
  const p = project(); const items = visibleItems().sort((a, b) => b.edited - a.edited).slice(0, 40);
  const lines = ['# Project context', '', '## About me and my goals', ...(aboutYouLine() ? [aboutYouLine()] : []), brief.value.trim() || '(no brief written yet)', '',
    `## Project: ${p ? p.title : '(none open)'}`, p && p.description ? p.description : '',
    `## Board: ${state.board ? state.board.title : '(none open)'}${state.tags.length ? ' tagged ' + state.tags.map((t) => '#' + t).join(' ') : ''} (${items.length} items)`];
  items.forEach((i) => {
    const d = dateText(i.edited); const tg = i.tags.length ? ' [' + i.tags.map((t) => '#' + t).join(' ') + ']' : '';
    if (i.type === 'note') lines.push(`- ${d} Note: ${i.text}${tg}`);
    else if (i.type === 'link') lines.push(`- ${d} Link: ${i.title} (${i.url})${tg}`);
    else if (i.type === 'model') lines.push(`- ${d} 3D model: ${i.file} (attach it to the chat if needed)${tg}`);
    else lines.push(`- ${d} Image: ${i.file} (attach it to the chat if needed)${tg}`);
  });
  lines.push('', '## What I need help with today', '(write your question here)');
  return lines.join('\n');
}
