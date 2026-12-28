/**
 * Client half of the maid-atelier cover bundle.
 *
 * Everything here is presentation over the maid-atelier skin's own hooks:
 *   - `--maid-palace-art` / the stage element's background for the backdrop,
 *   - the three `[data-maid-character]` images for the portraits.
 *
 * Nothing runs until the skin's scope attribute (`data-dsh-maid-atelier`) is on
 * <body>; every write is retracted when that attribute goes away, when the
 * config changes back to "not managed", or when this plugin unloads.
 */
window.__ModuleLoader__.load({
  id: 'dsh-maid-atelier-cover',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    /** Locale namespace this bundle registers and the config page binds. */
    const NS = 'maidAtelierCover';

    /** Loader row id from cordis.patch.yml; the settings namespace is derived from it. */
    const ROW_ID = 'maid-atelier-cover';

    /** Possible settings namespaces, most specific first. */
    const NAMESPACE_CANDIDATES = [`include:${ROW_ID}`, ROW_ID];

    /** Skin scope attribute owned by maid-atelier. */
    const SKIN_ATTRIBUTE = 'data-dsh-maid-atelier';

    /** The stage element carrying the backdrop. */
    const STAGE_SELECTOR = '[data-skin-chrome="character-stage"]';

    /** Slot name -> config field. */
    const SLOT_FIELDS = [
      ['left', 'leftPath'],
      ['right', 'rightPath'],
      ['vision', 'visionPath'],
    ];

    /** Extensions the Host route serves; the form validates against the same set. */
    const MEDIA_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.avif', '.bmp'];

    /** Defaults used when the settings service is unavailable. */
    const DEFAULTS = {
      showBackground: true,
      backgroundPath: '',
      showMaids: true,
      leftPath: '',
      rightPath: '',
      visionPath: '',
    };

    const zh = {
      meta: { title: '女仆工坊覆盖', description: '用自己的图片替换 maid-atelier 的背景与左右立绘，并可分别关闭两者。' },
      summary: '替换 maid-atelier 的背景与女仆立绘',
      title: '女仆工坊覆盖',
      intro: '这些设置只在你启用「深海女仆工坊」皮肤时生效；皮肤关闭时本插件不显示任何内容。图片由本机按路径读取，不会上传。',
      background: '背景',
      maids: '女仆立绘',
      showBackground: '显示背景',
      showBackgroundHint: '关闭后连皮肤原背景一起隐藏，可供其他背景插件接管。',
      showMaids: '显示女仆',
      showMaidsHint: '关闭后左右两侧立绘都不显示，背景不受影响。',
      backgroundPath: '背景图片路径',
      backgroundPathHint: '留空则沿用皮肤原背景。填写本机绝对路径，例如 C:\\Pictures\\bg.jpg',
      leftPath: '左女仆图片路径',
      leftPathHint: '留空则沿用皮肤原立绘。',
      rightPath: '右女仆图片路径',
      rightPathHint: '留空则沿用皮肤原立绘。',
      visionPath: '视觉形象图片路径',
      visionPathHint: 'Flash 视觉槽位，留空则沿用皮肤原有行为。',
      save: '保存',
      saving: '正在保存…',
      saved: '已保存',
      reset: '撤销修改',
      dirty: '有未保存的修改',
      unavailable: '此部署没有提供设置服务，无法保存。',
      notWritable: '当前配置被更高优先级的配置层固定，无法在此修改。',
      failed: '保存失败，配置未改变。',
      errorAbsolute: '必须填写本机绝对路径，例如 C:\\Pictures\\bg.jpg 或 /home/me/bg.jpg。',
      errorExtension: '只支持 png、jpg、jpeg、webp、gif、avif、bmp。',
      unsupported: '这台浏览器不支持该图片格式。',
    };

    const en = {
      meta: { title: 'Maid atelier cover', description: 'Replace the maid-atelier backdrop and both maid portraits with your own local images, and switch either layer off.' },
      summary: 'Override the maid-atelier backdrop and maid portraits',
      title: 'Maid atelier cover',
      intro: 'These settings apply only while the Abyssal Maid Atelier skin is on; with the skin off this plugin draws nothing. Images are read from this machine by path and never uploaded.',
      background: 'Backdrop',
      maids: 'Maid portraits',
      showBackground: 'Show backdrop',
      showBackgroundHint: 'Turning this off hides the skin backdrop too, so another background plugin can take over.',
      showMaids: 'Show maids',
      showMaidsHint: 'Turning this off hides both portraits; the backdrop is unaffected.',
      backgroundPath: 'Backdrop image path',
      backgroundPathHint: 'Empty keeps the skin backdrop. Use an absolute path on this machine, such as C:\\Pictures\\bg.jpg',
      leftPath: 'Left portrait path',
      leftPathHint: 'Empty keeps the skin portrait.',
      rightPath: 'Right portrait path',
      rightPathHint: 'Empty keeps the skin portrait.',
      visionPath: 'Alternate portrait path',
      visionPathHint: 'The Flash vision slot; empty keeps the skin behavior.',
      save: 'Save',
      saving: 'Saving…',
      saved: 'Saved',
      reset: 'Discard changes',
      dirty: 'Unsaved changes',
      unavailable: 'This deployment exposes no settings service, so nothing can be saved.',
      notWritable: 'A higher-priority configuration layer fixes these values; they cannot be edited here.',
      failed: 'Saving failed; the configuration is unchanged.',
      errorAbsolute: 'Enter an absolute path on this machine, such as C:\\Pictures\\bg.jpg or /home/me/bg.jpg.',
      errorExtension: 'Supported formats: png, jpg, jpeg, webp, gif, avif, bmp.',
      unsupported: 'This browser cannot decode that image format.',
    };

    /** Absolute path on Windows or POSIX. */
    function isAbsolutePath(value) {
      return /^[A-Za-z]:[\\/]/.test(value) || value.startsWith('\\\\') || value.startsWith('/');
    }

    /** Field-level validation, matching the Host route's own whitelist. */
    function validatePath(value) {
      const text = String(value ?? '').trim();
      if (text === '') return undefined;
      if (!isAbsolutePath(text)) return 'errorAbsolute';
      const at = text.lastIndexOf('.');
      if (at < 0 || !MEDIA_EXTENSIONS.includes(text.slice(at).toLowerCase())) return 'errorExtension';
      return undefined;
    }

    /** Lowercase extension of a configured path, or '' when it has none. */
    function extensionOf(value) {
      const text = String(value ?? '').trim();
      const at = text.lastIndexOf('.');
      return at < 0 ? '' : text.slice(at).toLowerCase();
    }

    /** Same-origin URL for one slot, versioned by the file name so a swap busts the cache. */
    function slotUrl(slot, value) {
      const extension = extensionOf(value) || '.png';
      return `maid-cover/${slot}${extension}`;
    }

    const CSS = `
html[data-maid-cover-bg="on"] body[${SKIN_ATTRIBUTE}] ${STAGE_SELECTOR} {
  --maid-palace-art: none;
  background-image: var(--maid-cover-backdrop) !important;
  background-position: center bottom !important;
  background-size: cover !important;
  background-repeat: no-repeat !important;
}
html[data-maid-cover-bg="off"] body[${SKIN_ATTRIBUTE}] ${STAGE_SELECTOR} {
  --maid-palace-art: none;
  background-image: none !important;
  background-color: transparent !important;
}
html[data-maid-cover-bg="off"] body[${SKIN_ATTRIBUTE}] [data-maid-boot-error]::before,
html[data-maid-cover-bg="off"] body[${SKIN_ATTRIBUTE}] [data-maid-boot-error]::after {
  display: none !important;
}
html[data-maid-cover-maids="off"] body[${SKIN_ATTRIBUTE}] [data-maid-character] {
  visibility: hidden !important;
  opacity: 0 !important;
}
`;

    /** One weak map per document keeps the portrait originals with the imported <img> nodes. */
    const origins = new WeakMap();

    /** Remember the skin's own src before the first write. */
    function remember(image) {
      if (origins.has(image)) return origins.get(image);
      const record = { src: image.getAttribute('src'), failed: false };
      origins.set(image, record);
      return record;
    }

    /**
     * Produce the live state the takeover reads.
     * @param value - current accepted config values.
     * @returns the normalized view used by every write below.
     */
    function normalize(value) {
      const merged = { ...DEFAULTS, ...(value ?? {}) };
      return {
        showBackground: merged.showBackground !== false,
        showMaids: merged.showMaids !== false,
        backgroundPath: String(merged.backgroundPath ?? '').trim(),
        leftPath: String(merged.leftPath ?? '').trim(),
        rightPath: String(merged.rightPath ?? '').trim(),
        visionPath: String(merged.visionPath ?? '').trim(),
      };
    }

    /**
     * Own the skin's backdrop and portraits for as long as the skin is mounted.
     * @param ctx - owning context; every registration and write is retracted by its effect.
     */
    function apply(ctx) {
      const doc = document;

      ctx.effect(() => {
        const html = doc.documentElement;
        const body = doc.body;
        const style = doc.createElement('style');
        style.dataset.maidCover = 'styles';
        style.textContent = CSS;
        const added = doc.head.querySelector('style[data-maid-cover="styles"]');
        if (added === null) doc.head.append(style);

        let state = normalize(DEFAULTS);
        let takesOver = false;
        let stageObserver;
        let bodyObserver;
        let disposed = false;

        /** Write the two presentation attributes the stylesheet keys off. */
        const paint = () => {
          if (disposed) return;
          if (!takesOver) {
            html.removeAttribute('data-maid-cover-bg');
            html.removeAttribute('data-maid-cover-maids');
            return;
          }
          const backgroundOn = state.showBackground;
          const hasBackdrop = state.backgroundPath !== '';
          if (!backgroundOn) html.setAttribute('data-maid-cover-bg', 'off');
          else if (hasBackdrop) {
            html.setAttribute('data-maid-cover-bg', 'on');
            html.style.setProperty('--maid-cover-backdrop', `url("${slotUrl('bg', state.backgroundPath)}")`);
          } else {
            html.removeAttribute('data-maid-cover-bg');
            html.style.removeProperty('--maid-cover-backdrop');
          }
          if (state.showMaids) html.removeAttribute('data-maid-cover-maids');
          else html.setAttribute('data-maid-cover-maids', 'off');
        };

        /** Restore one portrait to the skin's own image. */
        const restoreImage = (image) => {
          const record = origins.get(image);
          if (record === undefined) return;
          if (record.src === null) image.removeAttribute('src');
          else image.setAttribute('src', record.src);
        };

        /** Point one portrait slot at the configured file, or back at the skin's own. */
        const patchSlot = (slot, field) => {
          const value = state[field];
          doc.querySelectorAll(`[data-maid-character="${slot}"]`).forEach((node) => {
            if (!(node instanceof HTMLImageElement)) return;
            const record = remember(node);
            if (!takesOver || !state.showMaids || value === '' || record.failed) {
              restoreImage(node);
              return;
            }
            const next = slotUrl(slot, value);
            if (!node.src.endsWith(next)) {
              node.addEventListener('error', () => {
                // A broken slot goes back to the skin's own art instead of a broken icon.
                record.failed = true;
                restoreImage(node);
              }, { once: true });
              node.src = next;
            }
          });
        };

        /** Reconcile every slot; cheap enough to run on each config or DOM change. */
        const sync = () => {
          if (disposed) return;
          paint();
          for (const [slot, field] of SLOT_FIELDS) patchSlot(slot, field);
        };

        /** Attach the stage observer once the skin has mounted its stage. */
        const observeStage = () => {
          if (stageObserver !== undefined || disposed) return;
          const stage = doc.querySelector(STAGE_SELECTOR);
          if (stage === null) return;
          stageObserver = new MutationObserver(() => sync());
          stageObserver.observe(stage, { childList: true, subtree: true });
        };

        /** Enter or leave the skin scope. */
        const evaluateScope = () => {
          if (disposed) return;
          const scoped = body.hasAttribute(SKIN_ATTRIBUTE);
          if (scoped === takesOver) {
            if (scoped) sync();
            return;
          }
          takesOver = scoped;
          if (scoped) {
            observeStage();
            sync();
          } else {
            stageObserver?.disconnect();
            stageObserver = undefined;
            for (const node of doc.querySelectorAll('[data-maid-character]')) restoreImage(node);
            html.style.removeProperty('--maid-cover-backdrop');
            html.removeAttribute('data-maid-cover-bg');
            html.removeAttribute('data-maid-cover-maids');
          }
        };

        bodyObserver = new MutationObserver(() => evaluateScope());
        bodyObserver.observe(body, { attributes: true, attributeFilter: [SKIN_ATTRIBUTE] });
        // The stage mounts after the body attribute, so a childList watch on the
        // root recovers the observer once the skin builds its tree.
        const shellObserver = new MutationObserver(() => {
          if (!takesOver) return;
          if (stageObserver === undefined) observeStage();
        });
        shellObserver.observe(doc.body, { childList: true, subtree: true });

        // Accept config updates without reloading anything.
        const applyConfig = (value) => {
          state = normalize(value);
          evaluateScope();
        };

        ctx.inject(['configForms'], (child) => {
          child.effect(() => {
            const forms = NAMESPACE_CANDIDATES.map((namespace) => child.get('configForms').get(namespace));
            const read = () => {
              for (const form of forms) {
                const snapshot = form.getSnapshot();
                if (snapshot.status === 'ready') {
                  applyConfig(snapshot.value);
                  return;
                }
              }
              applyConfig(DEFAULTS);
            };
            const offs = forms.map((form) => form.subscribe(read));
            read();
            return () => {
              for (const off of offs) off();
            };
          }, 'maid-atelier-cover: config subscription');
        });

        evaluateScope();

        return () => {
          disposed = true;
          bodyObserver?.disconnect();
          shellObserver?.disconnect();
          stageObserver?.disconnect();
          for (const node of doc.querySelectorAll('[data-maid-character]')) restoreImage(node);
          html.style.removeProperty('--maid-cover-backdrop');
          html.removeAttribute('data-maid-cover-bg');
          html.removeAttribute('data-maid-cover-maids');
          style.remove();
        };
      }, 'maid-atelier-cover: skin takeover');
    }

    //#region configuration page
    const PAGE_CSS = `
.maid-cover-form{display:flex;flex-direction:column;gap:20px}
.maid-cover-intro{margin:0;color:var(--dsw-alias-label-secondary);font-size:13px;line-height:1.6}
.maid-cover-section{display:flex;flex-direction:column;gap:12px}
.maid-cover-heading{margin:0;font-size:13px;font-weight:600;color:var(--dsw-alias-label-primary)}
.maid-cover-row{display:flex;align-items:flex-start;gap:12px;min-height:34px}
.maid-cover-row-text{display:flex;flex-direction:column;gap:4px;min-width:0;flex:1}
.maid-cover-label{color:var(--dsw-alias-label-primary);font-size:13px}
.maid-cover-hint{margin:0;color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:1.5}
.maid-cover-switch{appearance:none;position:relative;flex:none;width:36px;height:20px;margin-top:6px;border-radius:10px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-3);cursor:pointer;transition:background .15s}
.maid-cover-switch::after{content:"";position:absolute;top:2px;left:2px;width:14px;height:14px;border-radius:50%;background:var(--dsw-alias-bg-overlay);transition:transform .15s}
.maid-cover-switch[aria-checked="true"]{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary)}
.maid-cover-switch[aria-checked="true"]::after{transform:translateX(16px)}
.maid-cover-field{display:flex;flex-direction:column;gap:6px}
.maid-cover-input{box-sizing:border-box;width:100%;min-height:34px;padding:0 10px;border-radius:8px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:13px}
.maid-cover-input:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.maid-cover-input[aria-invalid="true"]{border-color:var(--dsw-alias-state-error-primary)}
.maid-cover-error{margin:0;color:var(--dsw-alias-state-error-primary);font-size:12px}
.maid-cover-footer{display:flex;align-items:center;gap:12px;min-height:34px}
.maid-cover-button{height:34px;padding:0 14px;border-radius:8px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;cursor:pointer}
.maid-cover-button[data-primary="true"]{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary-inverted,var(--dsw-alias-label-primary))}
.maid-cover-button:disabled{opacity:.55;cursor:default}
.maid-cover-status{font-size:12px;color:var(--dsw-alias-label-tertiary)}
.maid-cover-status[data-tone="error"]{color:var(--dsw-alias-state-error-primary)}
`;

    /** One labelled switch row. */
    function SwitchRow({ id, label, hint, checked, disabled, onToggle, t }) {
      return h('div', { className: 'maid-cover-row' },
        h('div', { className: 'maid-cover-row-text' },
          h('span', { className: 'maid-cover-label' }, label),
          hint === undefined ? null : h('p', { className: 'maid-cover-hint' }, hint),
        ),
        h('button', {
          type: 'button',
          role: 'switch',
          className: 'maid-cover-switch',
          'aria-checked': checked ? 'true' : 'false',
          'aria-label': label,
          id,
          disabled,
          onClick: () => onToggle(!checked),
        }),
      );
    }

    /** One path input with its validation message. */
    function PathField({ id, label, hint, value, error, disabled, onChange, t }) {
      return h('div', { className: 'maid-cover-field' },
        h('label', { className: 'maid-cover-label', htmlFor: id }, label),
        h('input', {
          id,
          className: 'maid-cover-input',
          type: 'text',
          spellCheck: false,
          autoComplete: 'off',
          value,
          disabled,
          'aria-invalid': error === undefined ? 'false' : 'true',
          'aria-describedby': `${id}-hint`,
          placeholder: 'C:\\Pictures\\image.jpg',
          onChange: (event) => onChange(event.target.value),
        }),
        h('p', { className: 'maid-cover-hint', id: `${id}-hint` }, error === undefined ? hint : t(error)),
      );
    }

    /** The row's configuration page. */
    function CoverForm({ t, view, form }) {
      const snapshot = form?.state;
      const accepted = snapshot?.value ?? DEFAULTS;
      const [draft, setDraft] = React.useState(null);
      const [busy, setBusy] = React.useState(false);
      const [status, setStatus] = React.useState(null);

      const values = draft ?? normalize(accepted);
      const errors = {
        backgroundPath: validatePath(values.backgroundPath),
        leftPath: validatePath(values.leftPath),
        rightPath: validatePath(values.rightPath),
        visionPath: validatePath(values.visionPath),
      };
      const invalid = Object.values(errors).some((error) => error !== undefined);
      const writable = snapshot === undefined ? false : snapshot.status === 'ready' && snapshot.writable;
      const unavailable = snapshot !== undefined && snapshot.status === 'unavailable';

      const edit = (field, next) => {
        setStatus(null);
        setDraft({ ...values, [field]: next });
      };

      const save = async () => {
        if (form === undefined || invalid || busy) return;
        setBusy(true);
        setStatus(null);
        const ops = Object.keys(DEFAULTS).map((field) => ({ op: 'set', path: [field], value: values[field] }));
        try {
          const ok = await form.mutate(ops, snapshot?.revision);
          if (ok) {
            setDraft(null);
            setStatus({ tone: 'ok', text: t('saved') });
          } else setStatus({ tone: 'error', text: t('failed') });
        } catch {
          setStatus({ tone: 'error', text: t('failed') });
        } finally {
          setBusy(false);
        }
      };

      if (view === 'summary') {
        return h(React.Fragment, null, t('summary'));
      }
      if (form === undefined || unavailable) {
        return h('p', { className: 'maid-cover-intro' }, t('unavailable'));
      }

      return h('div', { className: 'maid-cover-form' },
        h('p', { className: 'maid-cover-intro' }, t('intro')),
        h('div', { className: 'maid-cover-section' },
          h('h4', { className: 'maid-cover-heading' }, t('background')),
          h(SwitchRow, {
            id: 'maid-cover-show-background',
            label: t('showBackground'),
            hint: t('showBackgroundHint'),
            checked: values.showBackground,
            disabled: !writable,
            onToggle: (next) => edit('showBackground', next),
            t,
          }),
          h(PathField, {
            id: 'maid-cover-background-path',
            label: t('backgroundPath'),
            hint: t('backgroundPathHint'),
            value: values.backgroundPath,
            error: errors.backgroundPath,
            disabled: !writable,
            onChange: (next) => edit('backgroundPath', next),
            t,
          }),
        ),
        h('div', { className: 'maid-cover-section' },
          h('h4', { className: 'maid-cover-heading' }, t('maids')),
          h(SwitchRow, {
            id: 'maid-cover-show-maids',
            label: t('showMaids'),
            hint: t('showMaidsHint'),
            checked: values.showMaids,
            disabled: !writable,
            onToggle: (next) => edit('showMaids', next),
            t,
          }),
          h(PathField, {
            id: 'maid-cover-left-path',
            label: t('leftPath'),
            hint: t('leftPathHint'),
            value: values.leftPath,
            error: errors.leftPath,
            disabled: !writable,
            onChange: (next) => edit('leftPath', next),
            t,
          }),
          h(PathField, {
            id: 'maid-cover-right-path',
            label: t('rightPath'),
            hint: t('rightPathHint'),
            value: values.rightPath,
            error: errors.rightPath,
            disabled: !writable,
            onChange: (next) => edit('rightPath', next),
            t,
          }),
          h(PathField, {
            id: 'maid-cover-vision-path',
            label: t('visionPath'),
            hint: t('visionPathHint'),
            value: values.visionPath,
            error: errors.visionPath,
            disabled: !writable,
            onChange: (next) => edit('visionPath', next),
            t,
          }),
        ),
        h('div', { className: 'maid-cover-footer' },
          h('button', {
            type: 'button',
            className: 'maid-cover-button',
            'data-primary': 'true',
            disabled: !writable || busy || invalid,
            onClick: save,
          }, busy ? t('saving') : t('save')),
          draft === null ? null : h('button', {
            type: 'button',
            className: 'maid-cover-button',
            disabled: busy,
            onClick: () => {
              setDraft(null);
              setStatus(null);
            },
          }, t('reset')),
          status !== null
            ? h('span', { className: 'maid-cover-status', 'data-tone': status.tone }, status.text)
            : draft === null ? null : h('span', { className: 'maid-cover-status' }, t('dirty')),
          !writable ? h('span', { className: 'maid-cover-status', 'data-tone': 'error' }, t('notWritable')) : null,
        ),
      );
    }
    //#endregion

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'maid-atelier-cover: dictionaries');
        ctx.effect(() => {
          const style = document.createElement('style');
          style.dataset.maidCover = 'page';
          style.textContent = PAGE_CSS;
          document.head.append(style);
          return () => style.remove();
        }, 'maid-atelier-cover: page styles');

        apply(ctx);

        ctx.slots.inject('plugins.row.config', () => ctx.slots.register({
          name: 'plugins.row.config',
          key: `dsh-maid-atelier-cover#${ROW_ID}`,
          locale: NS,
        }, CoverForm));
      },
    };
  },
});
