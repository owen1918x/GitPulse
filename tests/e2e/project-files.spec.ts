import { expect, test } from '@playwright/test';
import { projectSchema } from '../../packages/shared/index';

test('项目文件：右侧文件树浏览、搜索、Markdown 模式切换、保存与冲突审核', async ({ page }) => {
  const project = projectSchema.parse({
    id: 'ws-demo',
    name: 'DemoRepo',
    path: '/mock/demo',
    branch: 'main',
    latest: '',
    remote: '',
    common: '',
    refs: ['main'],
    enabled: true,
  });

  let diskContent = '# Hello GitPulse\n\nInitial paragraph.\n';
  let diskMtime = 1_700_000_000_000;
  let triggerConflict = false;
  const saves: { force?: boolean, expectedMtimeMs?: number, diskMtime: number }[] = [];

  await page.route('**/api/state', async (route) => {
    const response = await route.fetch();
    const state = await response.json();
    const copy = { ...project, id: 'ws-copy', name: 'DemoCopy', link: project.id, path: '/mock/copy' };
    await route.fulfill({ response, json: { ...state, projects: [project, copy], config: { ...state.config, onboard: true } } });
  });

  await page.route('**/api/projects/ws-*/workspace/files/tree**', async (route) => {
    const url = new URL(route.request().url());
    const dir = url.searchParams.get('dir') || '';
    if (!dir) {
      await route.fulfill({
        json: {
          dir: '',
          entries: [
            { name: 'src', path: 'src', type: 'directory' },
            { name: 'README.md', path: 'README.md', type: 'file', sizeBytes: diskContent.length, mtimeMs: diskMtime },
          ],
        },
      });
      return;
    }
    await route.fulfill({
      json: {
        dir,
        entries: [
          { name: 'main.ts', path: 'src/main.ts', type: 'file', sizeBytes: 32, mtimeMs: diskMtime },
        ],
      },
    });
  });

  await page.route('**/api/projects/ws-*/workspace/files/search**', async (route) => {
    const url = new URL(route.request().url());
    const q = url.searchParams.get('q') || '';
    await route.fulfill({
      json: {
        query: q,
        mode: q.includes('*') ? 'glob' : 'fuzzy',
        entries: [{ path: 'src/main.ts', score: 95 }],
        truncated: false,
      },
    });
  });

  await page.route('**/api/projects/ws-*/workspace/files/content**', async (route) => {
    const method = route.request().method();
    if (method === 'GET') {
      const url = new URL(route.request().url());
      const filePath = url.searchParams.get('path') || '';
      if (filePath === 'README.md') {
        await route.fulfill({
          json: {
            path: 'README.md',
            content: url.pathname.includes('/ws-copy/') ? '# Copy only' : diskContent,
            sizeBytes: diskContent.length,
            mtimeMs: diskMtime,
            readonly: false,
            hasUtf8Bom: false,
            eol: 'lf',
            isBinary: false,
          },
        });
        return;
      }
      await route.fulfill({
        json: {
          path: filePath,
          content: 'export const greeting = "hi";\n',
          sizeBytes: 30,
          mtimeMs: diskMtime,
          readonly: false,
          hasUtf8Bom: false,
          eol: 'lf',
          isBinary: false,
        },
      });
      return;
    }

    // PUT save
    const body = route.request().postDataJSON() as { path: string, content: string, force?: boolean, expectedMtimeMs?: number };
    saves.push({ force: body.force, expectedMtimeMs: body.expectedMtimeMs, diskMtime });
    if (triggerConflict && !body.force) {
      await route.fulfill({
        status: 409,
        json: {
          code: 'EXTERNAL_CONFLICT',
          message: '文件已被外部修改',
          diskSnapshot: {
            path: body.path,
            content: '# External Disk Change\n',
            sizeBytes: 23,
            mtimeMs: diskMtime + 1000,
            readonly: false,
            hasUtf8Bom: false,
            eol: 'lf',
            isBinary: false,
          },
        },
      });
      return;
    }
    diskContent = body.content;
    diskMtime += 2000;
    await route.fulfill({ json: { path: body.path, sizeBytes: diskContent.length, mtimeMs: diskMtime } });
  });

  await page.route('**/api/projects/ws-*/workspace/diff/refs', route =>
    route.fulfill({ json: { currentBranch: 'main', defaultBaseBranch: 'main', branches: ['main'], recentCommits: [] } }));
  await page.route('**/api/projects/ws-*/workspace/diff/summary**', route =>
    route.fulfill({
      json: {
        target: { source: 'uncommitted' },
        files: [{ path: 'README.md', changeKind: 'modified', additions: 2, deletions: 1, isBinary: false }],
        totalAdditions: 2,
        totalDeletions: 1,
        truncated: false,
      },
    }));
  await page.route('**/api/projects/ws-*/workspace/diff/file**', route =>
    route.fulfill({
      json: {
        path: 'README.md',
        changeKind: 'modified',
        isBinary: false,
        oldContent: '# Old Title\n',
        newContent: diskContent,
      },
    }));

  const workspaceRequests: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/workspace/'))
      workspaceRequests.push(new URL(request.url()).pathname);
  });
  await page.goto('/files?project=removed&file=README.md');
  await expect(page.getByRole('heading', { name: '项目不可用' })).toBeVisible();
  await expect(page.locator('.editor-tab')).toHaveCount(0);
  await page.getByRole('button', { name: '前往项目管理' }).click();
  await expect(page).toHaveURL(/\/projects$/);
  expect(workspaceRequests).toEqual([]);

  await page.goto('/files?project=ws-demo&file=README.md');
  const treeRow = page.getByRole('treeitem', { name: /^README\.md/ });
  await expect(treeRow).toBeVisible();
  expect((await page.locator('.pierre-tree-wrap').boundingBox())!.height).toBeGreaterThan(100);

  const rowHeight = () => treeRow.evaluate(el => el.getBoundingClientRect().height);
  const standardHeight = await rowHeight();
  await page.evaluate(() => {
    localStorage.setItem('gp-density', 'compact');
    window.dispatchEvent(new StorageEvent('storage', { key: 'gp-density', newValue: 'compact', storageArea: localStorage }));
  });
  await expect.poll(rowHeight).toBeLessThan(standardHeight);

  // Verify right-side file tree placement (to the right of editor column)
  const editorBox = await page.locator('.editor-column').boundingBox();
  const treeBox = await page.locator('.file-tree-pane').boundingBox();
  expect(editorBox).not.toBeNull();
  expect(treeBox).not.toBeNull();
  expect(treeBox!.x).toBeGreaterThanOrEqual(editorBox!.x + editorBox!.width - 2);

  // Verify Live-Markdown preview mode renders README content and edits mark tab dirty
  const editor = page.getByRole('textbox', { name: '编辑 README.md' });
  await expect(editor).toContainText('Hello GitPulse');
  await editor.fill('# Hello GitPulse Updated\n\nSaved via Ctrl+S.\n');
  await expect(page.locator('.editor-tab .dirty-dot')).toBeVisible();

  // The same path in another checkout must not inherit this draft or its save target.
  const checkout = page.getByRole('combobox', { name: '选择仓库副本' });
  await checkout.click();
  await page.getByRole('option', { name: /DemoCopy/ }).click();
  await expect(page).toHaveURL(/project=ws-copy/);
  await expect(page.locator('.editor-tab')).toHaveCount(0);
  await treeRow.dblclick();
  await expect(editor).toContainText('Copy only');
  await checkout.click();
  await page.getByRole('option', { name: /DemoRepo/ }).click();
  await expect(page).toHaveURL(/project=ws-demo/);
  await expect(editor).toContainText('Hello GitPulse Updated');
  await editor.focus();

  // Save via Ctrl+S
  await page.keyboard.press('Control+s');
  await expect(page.locator('.editor-tab .dirty-dot')).toHaveCount(0);
  expect(diskContent).toContain('Hello GitPulse Updated');
  expect(saves).toHaveLength(1);
  expect(saves[0].expectedMtimeMs).toBe(saves[0].diskMtime);

  // Switch to Split Markdown mode & verify readonly preview renders right pane
  await page.getByRole('button', { name: '分屏', exact: true }).click();
  await expect(page.locator('.md-split-right')).toContainText('Hello GitPulse Updated');

  await page.route('**/workspace/files/blame**', route => route.fulfill({
    json: {
      status: 'success',
      ranges: Array.from({ length: 5 }, (_, i) => ({
        startLine: i + 1,
        endLine: i + 1,
        sha: String(i),
        shortSha: String(i),
        author: 'Tester',
        summary: '测试行归属',
        authorTime: 1,
      })),
    },
  }));

  // Switch back to Preview and trigger 409 External Conflict banner
  await page.getByRole('button', { name: '预览', exact: true }).click();
  const shell = page.locator('.shell');
  const diffToolbar = page.locator('.diff-toolbar');
  const changes = page.getByRole('button', { name: '显示变更' });
  await changes.click();
  await diffToolbar.getByText('分栏', { exact: true }).click();
  await changes.click();
  await page.setViewportSize({ width: 1300, height: 960 });
  await expect(shell).not.toHaveClass(/collapsed/);
  triggerConflict = true;
  await editor.fill(`# Local Conflicting Draft\n${'More lines\n'.repeat(50)}`);
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page.locator('.conflict-banner')).toContainText('文件在磁盘上已被外部修改');
  await expect(shell).toHaveClass(/collapsed/);
  await expect(page.locator('.conflict-legend')).toContainText('左侧');
  await page.setViewportSize({ width: 390, height: 650 });
  const blame = page.getByRole('button', { name: 'Blame', exact: true });
  await blame.click();
  await changes.click();
  await expect(page.locator('.blame-row')).toHaveCount(5);
  const review = page.locator('.editor-stage .diff-host');
  await review.scrollIntoViewIfNeeded();
  await expect(review).toBeInViewport({ ratio: 0.9 });
  await expect.poll(() => review.evaluate(el => el.clientHeight)).toBeGreaterThan(120);
  await page.getByRole('button', { name: '关闭 Blame' }).click();
  await changes.click();
  await page.getByRole('button', { name: '采用磁盘版本' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: '丢弃本地修改' }).click();
  await expect(editor).toContainText('External Disk Change');
  await expect(page.locator('.conflict-banner')).toHaveCount(0);

  await page.setViewportSize({ width: 1440, height: 960 });
  await page.getByRole('button', { name: '展开导航栏' }).click();

  // Toggle Git Diff view
  await page.getByRole('button', { name: '显示变更' }).click();
  await expect(page.locator('.diff-compare-bar')).toBeVisible();
  await expect(page.locator('.diff-viewer-root')).toContainText('Old Title');

  await diffToolbar.getByText('单栏', { exact: true }).click();
  await page.setViewportSize({ width: 1300, height: 960 });
  await expect(shell).not.toHaveClass(/collapsed/);
  await page.setViewportSize({ width: 1440, height: 960 });
  await diffToolbar.getByText('分栏', { exact: true }).click();
  await expect(shell).not.toHaveClass(/collapsed/);
  await page.setViewportSize({ width: 1300, height: 960 });
  await expect(shell).toHaveClass(/collapsed/);
  await page.setViewportSize({ width: 390, height: 650 });
  const treeToggle = page.getByRole('button', { name: '切换项目文件树' });
  await expect(treeToggle).toBeVisible();
  await expect(page.getByRole('separator', { name: '调整文件树宽度' })).toBeHidden();
  await expect.poll(() => page.locator('.file-tree-pane').evaluate(el =>
    el.getBoundingClientRect().top >= document.querySelector('.editor-column')!.getBoundingClientRect().bottom - 1,
  )).toBe(true);
  for (const bar of ['.bar-controls', '.diff-toolbar', '.diff-compare-bar']) {
    const buttons = page.locator(bar).getByRole('button');
    await expect(buttons.first()).toBeVisible();
    for (const button of await buttons.all())
      await expect(button).toBeInViewport({ ratio: 1 });
  }
  await blame.click();
  await expect(page.locator('.blame-row')).toHaveCount(5);
  const diffHost = page.locator('.diff-host');
  await expect.poll(() => diffHost.evaluate(el => el.clientHeight)).toBeGreaterThan(120);
  await expect(diffHost).toBeInViewport({ ratio: 0.8 });
  await page.getByRole('button', { name: '关闭 Blame' }).click();
  await treeToggle.click();
  await expect(page.locator('.file-tree-pane')).toBeHidden();
  await treeToggle.click();
  await page.setViewportSize({ width: 1440, height: 960 });

  // Search files via right-side search bar without losing browse mode
  const searchBox = page.getByRole('textbox', { name: '搜索项目文件' });
  await searchBox.fill('*.ts');
  await expect(page.locator('.search-results')).toContainText('main.ts');
  await page.locator('.search-results button').first().click();
  await expect(page.locator('.editor-tab')).toHaveCount(2);

  // Toggle right file tree with Ctrl+B
  await page.keyboard.press('Control+b');
  await expect(page.locator('.file-tree-pane')).toHaveCount(0);
  await page.keyboard.press('Control+b');
  await expect(page.locator('.file-tree-pane')).toBeVisible();

  const handle = page.getByRole('separator', { name: '调整文件树宽度' });
  await handle.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(handle).toHaveAttribute('aria-valuenow', '270');
  await page.keyboard.press('End');
  await expect(handle).toHaveAttribute('aria-valuenow', '420');
  await page.keyboard.press('Home');
  await expect(handle).toHaveAttribute('aria-valuenow', '200');
  await expect(page.locator('.file-tree-pane')).toHaveCSS('width', '200px');

  await treeRow.focus();
  await page.keyboard.press('Shift+F10');
  const menu = page.getByRole('menu');
  await expect(menu.getByRole('menuitem', { name: '打开文件' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(menu.getByRole('menuitem', { name: '在固定标签页打开' })).toBeFocused();
  await page.keyboard.press('End');
  await expect(menu.getByRole('menuitem', { name: '复制绝对路径' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(menu.getByRole('menuitem', { name: '打开文件' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(treeRow).toBeFocused();

  await treeRow.click({ button: 'right' });
  await expect(menu).toBeFocused();
  await expect(menu.locator('[data-highlighted]')).toHaveCount(0);
  await page.keyboard.press('ArrowDown');
  await expect(menu.getByRole('menuitem', { name: '打开文件' })).toHaveAttribute('data-highlighted', '');
  await page.keyboard.press('Tab');
  await expect(menu).toHaveCount(0);
  await expect(treeRow).toBeFocused();

  await page.keyboard.press('Control+p');
  await expect(searchBox).toBeFocused();

  // main.ts was opened from search, so its row is already selected; double-clicking still pins it.
  const mainTab = page.locator('.editor-tab', { hasText: 'main.ts' });
  await expect(mainTab).toHaveClass(/preview/);
  await page.getByRole('treeitem', { name: /^main\.ts/ }).dblclick();
  await expect(mainTab).not.toHaveClass(/preview/);

  // Page shortcuts stay inert while another dialog owns the keyboard.
  await page.locator('.editor-tab', { hasText: 'README.md' }).click();
  await page.getByRole('button', { name: '显示变更' }).click();
  await editor.fill(`# Long\n\n${Array.from({ length: 160 }, (_, i) => `Line ${i + 1}`).join('\n\n')}\n`);
  const savesBefore = saves.length;
  const tabsBefore = await page.locator('.editor-tab').count();
  await page.keyboard.press('Control+k');
  const commands = page.getByRole('combobox', { name: '搜索页面与操作' });
  await expect(commands).toBeFocused();
  await page.keyboard.press('Control+s');
  await page.keyboard.press('Control+w');
  await page.keyboard.press('Escape');
  await expect(commands).toBeHidden();
  expect(saves).toHaveLength(savesBefore);
  await expect(page.locator('.editor-tab')).toHaveCount(tabsBefore);

  // Preview and source each keep their own scroll offset.
  const previewScroller = page.locator('.live-md-host .cm-scroller');
  const topLine = () => previewScroller.evaluate((el) => {
    const top = el.getBoundingClientRect().top;
    const lines = [...el.querySelectorAll('.cm-line')];
    return lines.find(line => line.textContent && line.getBoundingClientRect().top >= top)?.textContent ?? '';
  });
  // CodeMirror redraws its viewport a frame or two after a programmatic scroll.
  await previewScroller.evaluate(async (el) => {
    el.scrollTop = 1200;
    for (let i = 0; i < 4; i++)
      await new Promise(requestAnimationFrame);
  });
  const before = await topLine();
  expect(before).toMatch(/^Line \d+$/);
  await page.getByRole('button', { name: '源码', exact: true }).click();
  const code = page.locator('.code-host');
  const rendered = page.locator('.md-split-right');
  const scrollTop = (pane: typeof code) => pane.evaluate(el => el.scrollTop);
  const scrollTo = async (pane: typeof code, offset: number) => {
    await expect.poll(() => pane.evaluate(el => el.scrollHeight - el.clientHeight)).toBeGreaterThan(offset);
    await pane.evaluate((el, y) => {
      el.scrollTop = y;
    }, offset);
    await expect.poll(() => scrollTop(pane)).toBe(offset);
  };
  await scrollTo(code, 360);
  await page.getByRole('button', { name: '分屏', exact: true }).click();
  await scrollTo(code, 720);
  await scrollTo(rendered, 960);
  await page.getByRole('button', { name: '源码', exact: true }).click();
  await expect.poll(() => scrollTop(code)).toBe(360);
  await page.getByRole('button', { name: '分屏', exact: true }).click();
  await expect.poll(() => scrollTop(code)).toBe(720);
  await expect.poll(() => scrollTop(rendered)).toBe(960);
  await page.getByRole('button', { name: '预览', exact: true }).click();
  await expect.poll(topLine).toBe(before);

  // Entering and leaving Git Diff also preserves the latest preview scroll offset.
  await previewScroller.dispatchEvent('wheel', { bubbles: true, deltaY: 1200 });
  await previewScroller.evaluate(async (el) => {
    el.scrollTop = 2400;
    for (let i = 0; i < 4; i++)
      await new Promise(requestAnimationFrame);
  });
  const beforeDiff = await topLine();
  expect(beforeDiff).toMatch(/^Line \d+$/);
  expect(beforeDiff).not.toBe(before);
  await page.getByRole('button', { name: '显示变更' }).click();
  await expect(page.locator('.diff-viewer-root')).toBeVisible();
  await page.getByRole('button', { name: '显示变更' }).click();
  await expect.poll(topLine).toBe(beforeDiff);
});
