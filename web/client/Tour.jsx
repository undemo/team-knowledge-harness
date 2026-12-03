import { useId, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

export const TOUR_STEPS = [
  {
    target: '[data-tour="depth"], [data-tour="scenario-long"]',
    governance: null,
    title: '长文档只读关键段',
    text: '遇到七千多字的会议纪要，系统不会把整篇都喂给模型，而是先扫一遍、只读关键段落。在 126 题的测评里，平均比整篇全读省下约三成半的 Token。',
  },
  {
    target: '.vb-cite-chip',
    governance: null,
    title: '点角标直接定位原文',
    text: '回答里的每条结论都能找到出处。点一下小数字，右边直接翻到文末最终拍板的那一段，并用绿底标出来。',
  },
  {
    target: '[data-tour="member"]',
    governance: null,
    title: '换个身份看越权拦截',
    text: '点这里可以随时切换成不同的员工。普通成员问财务底价会被直接挡住，连目录里都看不到；换成有权限的人来问，就能正常查到。',
  },
  {
    target: '[data-tour="tab-review"]',
    governance: 'review',
    title: '规则打架时自动理清并合并',
    text: '同一件事有两套说法时，系统不会乱猜，而是标出矛盾。负责人点一下，选定一套或合并成新规则，校验通过后立刻生效。',
  },
  {
    target: '[data-tour="version-graph"]',
    governance: 'versions',
    title: '越用越懂团队，改动随时可回看',
    text: '团队常用的简称会被自动记住；旧文档一改，相关规则也跟着停用；校验只重测受影响的题。每一步变化都在图谱里清清楚楚，随时可以撤销。',
  },
];

const clamp = (value, min, max) => Math.max(min, Math.min(value, max));

export default function Tour({ step, onStep, children, missingAction }) {
  const id = useId();
  const layer = useRef(null);
  const bubble = useRef(null);
  const cutout = useRef(null);
  const ring = useRef(null);
  const { target: selector, title, text } = TOUR_STEPS[step];

  useLayoutEffect(() => {
    let target;
    let frame;
    const resize = new ResizeObserver(schedule);
    resize.observe(bubble.current);
    resize.observe(document.querySelector('.vb-workbench'));

    function position() {
      const next = selector.split(', ').flatMap((query) => [...document.querySelectorAll(query)])
        .find((element) => element.checkVisibility());
      if (target !== next) {
        if (target) resize.unobserve(target);
        target = next;
        if (target) {
          resize.observe(target);
          target.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
        }
      }

      const card = bubble.current;
      layer.current.toggleAttribute('data-anchored', Boolean(target));
      if (!target) {
        cutout.current.setAttribute('width', 0);
        ring.current.setAttribute('width', 0);
        card.dataset.place = 'center';
        return;
      }

      const { left, top, right, bottom, width, height } = target.getBoundingClientRect();
      for (const rect of [cutout.current, ring.current]) {
        rect.setAttribute('x', left - 8);
        rect.setAttribute('y', top - 8);
        rect.setAttribute('width', width + 16);
        rect.setAttribute('height', height + 16);
      }

      const margin = 12;
      const gap = 20;
      const cardWidth = card.offsetWidth;
      const x = clamp(left, margin, window.innerWidth - cardWidth - margin);
      const above = top - gap - margin;
      const below = window.innerHeight - bottom - gap - margin;
      const content = card.firstElementChild;
      const neededHeight = content.firstElementChild.scrollHeight + content.lastElementChild.offsetHeight;
      const placeBelow = neededHeight <= below || below >= above;
      const available = Math.max(0, placeBelow ? below : above);
      card.dataset.place = placeBelow ? 'below' : 'above';
      card.style.setProperty('--tour-x', `${x}px`);
      card.style.setProperty('--tour-y', `${clamp(placeBelow ? bottom + gap : top - gap, margin, window.innerHeight - margin)}px`);
      card.style.setProperty('--tour-height', `${available}px`);
      card.style.setProperty('--tour-arrow', `${clamp((left + right) / 2 - x, 16, cardWidth - 16)}px`);
    }

    function schedule() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(position);
    }

    const changes = new MutationObserver(schedule);
    changes.observe(document.getElementById('root'), { childList: true, subtree: true });
    window.addEventListener('resize', schedule);
    window.addEventListener('scroll', schedule, true);
    position();

    function escape(event) {
      if (event.key !== 'Escape' || document.querySelector(':popover-open, [role="dialog"][data-state="open"]')) return;
      event.preventDefault();
      onStep(null);
    }
    window.addEventListener('keydown', escape, true);
    return () => {
      cancelAnimationFrame(frame);
      changes.disconnect();
      resize.disconnect();
      window.removeEventListener('resize', schedule);
      window.removeEventListener('scroll', schedule, true);
      window.removeEventListener('keydown', escape, true);
    };
  }, [onStep, selector]);

  return createPortal(
    <div className="vb-tour-layer" ref={layer}>
      <svg className="vb-tour-mask" width="100%" height="100%" aria-hidden="true">
        <mask id={id}>
          <rect width="100%" height="100%" fill="white" />
          <rect ref={cutout} rx="10" fill="black" />
        </mask>
        <rect width="100%" height="100%" mask={`url(#${id})`} className="vb-tour-shade" />
        <rect ref={ring} rx="10" className="vb-tour-ring" />
      </svg>
      <section className="vb-tour-bubble" ref={bubble} role="dialog" aria-labelledby={`${id}-title`}>
        <div className="vb-tour-content">
          <div className="vb-tour-body">
            <span className="vb-tour-count vb-mono">{step + 1} / {TOUR_STEPS.length}</span>
            <h2 id={`${id}-title`}>{title}</h2>
            <p>{text}</p>
            {children}
            {missingAction ? <div className="vb-tour-missing">{missingAction}</div> : null}
          </div>
          <footer className="vb-tour-footer">
            <div className="vb-tour-dots" role="group" aria-label="导览进度">
              {TOUR_STEPS.map(({ title: label }, index) => (
                <button key={label} type="button" aria-label={`第 ${index + 1} 步：${label}`} aria-current={index === step ? 'step' : undefined}
                  onClick={() => onStep(index)} />
              ))}
            </div>
            <div className="vb-tour-navigation">
              <button type="button" className="vb-chip-btn" onClick={() => onStep(null)}>跳过</button>
              {step > 0 ? <button type="button" className="vb-chip-btn" onClick={() => onStep(step - 1)}>上一步</button> : null}
              <button type="button" className="vb-chip-btn vb-tour-primary"
                onClick={() => onStep(step + 1 < TOUR_STEPS.length ? step + 1 : null)}>
                {step + 1 < TOUR_STEPS.length ? '下一步 →' : '完成导览'}
              </button>
            </div>
          </footer>
        </div>
      </section>
    </div>,
    document.body
  );
}
