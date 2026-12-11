/**
 * 今日菜单（数据层）
 *
 * 菜单是“公告 / 开单”的唯一数据源，改菜单不需要改代码：
 * 在网站「今日菜单」页按一行一条的格式编辑即可。
 *
 * 格式：业务类型 | 老师 | 业务 | 价格 | 名额
 * 例：  摄影 | 小铃 | 摄影盲盒 | 100w | 2
 */

export type MenuItem = {
  id: string;
  businessType: string;
  staffId: string;
  serviceName: string;
  priceInfo: string;
  slots: number;
  note: string;
};

/** 公告里支持的业务类型；菜单里也可以写别的类型，不会被拒绝 */
export const BUSINESS_TYPES = ['速写', '摄影', '设卡', '肖像铭牌', '盲盒'] as const;

export const MENU_STORAGE_KEY = 'ffxiv-roll-menu-v1';

/**
 * 示例菜单：按 p3 / p4 的当日菜单整理。
 * 价格或名额不确定的留空 / 写 1，正式开单前请在「今日菜单」页核对。
 */
export const DEFAULT_MENU_TEXT = `# 格式：业务类型 | 老师 | 业务 | 价格 | 名额 | 备注
# 价格可以留空；名额不写默认为 1；备注也可以不写
# 下面是根据 p3/p4 整理的示例，请按当天菜单修改后再保存

# —— 速写 ——
速写 | 调味海苔(染春景) | 拍公肥小食 | 200w | 2 | 不接铠甲/异色皮；不接龙/鲁加/大猫
速写 | 楚川 | 转手绘肖像 | 500w | 1 | 需自带的图；只要女号无眼镜
速写 | 空蝉苍 | 桌宠 | 1kw | 1 |
速写 | 生巧椰椰冰 | 盲盒B | 500w | 1 |
速写 | 郎景 | 简单设卡 |  | 1 | 不接大猫/鲁加/复杂配饰/镜头
速写 | Lgniss | 一盘 | 2kw | 1 | 公掉了*1；烦掉了*1
速写 | 塞冰的幻想 | 盲盒 | 500w | 2 |

# —— 摄影 ——
摄影 | Clitus | 摄影盲盒 | 无偿 | 1 | 不接大猫/光武
摄影 | 小铃 | 摄影盲盒 | 100w | 2 | 只接龙猫兔人精
摄影 | 苍焰 | 立等可取证件照 | 150w | 1 |
摄影 | 云志 | 电影照盲盒 |  | 1 | 只接奇幻/中世纪设定
摄影 | 星天开门神 | 跟拍 | 无偿 | 1 |

# —— 设卡 ——
设卡 | 维加斯 | 神裁盲盒 | 520w | 1 | 一份一人食
`;

export type ParseMenuResult = {
  items: MenuItem[];
  errors: string[];
};

/**
 * 解析菜单文本。只要有一行格式不对就返回错误，避免“悄悄少一条业务”。
 */
export function parseMenuText(text: string): ParseMenuResult {
  const items: MenuItem[] = [];
  const errors: string[] = [];

  text.split(/\r?\n/).forEach((rawLine, index) => {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) return;

    const parts = line.split(/[|｜]/).map((part) => part.trim());
    if (parts.length < 3) {
      errors.push(`第 ${index + 1} 行：至少需要「业务类型 | 老师 | 业务」三段，用竖线分隔。`);
      return;
    }

    const [businessType, staffId, serviceName, priceInfo = '', slotsText = '', note = ''] = parts;
    if (!businessType || !staffId || !serviceName) {
      errors.push(`第 ${index + 1} 行：业务类型、老师、业务都不能为空。`);
      return;
    }

    let slots = 1;
    if (slotsText) {
      slots = Number.parseInt(slotsText, 10);
      if (!Number.isFinite(slots) || slots < 1) {
        errors.push(`第 ${index + 1} 行：名额要写大于 0 的数字（不写默认为 1）。`);
        return;
      }
    }

    items.push({
      id: `menu-${index + 1}-${businessType}-${staffId}-${serviceName}`,
      businessType,
      staffId,
      serviceName,
      priceInfo,
      slots,
      note,
    });
  });

  if (!items.length && !errors.length) {
    errors.push('菜单还是空的，请至少写一行，例如：摄影 | 小铃 | 摄影盲盒 | 100w | 2');
  }

  return { items, errors };
}

// -------------------- 宽松格式识别（从聊天/菜单直接粘贴） --------------------

function normalizeType(type: string): string {
  return type === '铭牌' ? '肖像铭牌' : type;
}

function normalizePrice(price: string): string {
  return price.replace(/\s+/g, '').replace(/KW/g, 'kw').replace(/W/g, 'w');
}

/**
 * 业务类型猜法：先看业务名里的关键词，再退回当前分类。
 * 例：摄影盲盒 → 摄影；消灾盲盒 → 盲盒；简单设卡 → 设卡。
 */
function inferBusinessType(serviceName: string, fallback: string): string {
  if (/摄影|光摄/.test(serviceName)) return '摄影';
  if (/设卡/.test(serviceName)) return '设卡';
  if (/铭牌/.test(serviceName)) return '肖像铭牌';
  if (/盲盒/.test(serviceName)) return '盲盒';
  return fallback || '速写';
}

/**
 * 识别这种“从菜单/聊天里直接复制”的格式：
 *
 *   2.焚川 嬷童降世 自带肖像转手绘 500w
 *   3.蒼焰 摄影盲盒 500w 本次婉拒现代风糖水风
 *   4.牧村实 盲盒b*1
 *
 * 也支持分类标题（速写 / 摄影 / 设卡 / 铭牌）作为后续条目的类型。
 * 识别结果是“猜测”，填进菜单后仍可手动修改。
 */
export function parseLooseMenuText(text: string): ParseMenuResult {
  // 如果本来就是竖线格式，直接走严格解析
  if (/[|｜]/.test(text)) {
    return parseMenuText(text);
  }

  const items: MenuItem[] = [];
  const errors: string[] = [];
  let currentType = '速写';

  text.split(/\r?\n/).forEach((rawLine, index) => {
    let line = rawLine.trim();
    if (!line || line.startsWith('#') || line.startsWith('//')) return;

    // 去掉行首编号：2. / 2、 / 2) / 二、
    line = line.replace(/^\s*(?:\d+|[一二三四五六七八九十]+)\s*[.、．)）]\s*/, '').trim();
    if (!line) return;

    // 分类标题，或“摄影 小铃 ...”这种类型前缀
    let explicitType = '';
    const typeMatch = line.match(/^[【\[]?(速写|摄影|设卡|肖像铭牌|铭牌|盲盒)[】\]]?\s*[:：]?\s*/);
    if (typeMatch) {
      const rest = line.slice(typeMatch[0].length).trim();
      if (!rest) {
        currentType = normalizeType(typeMatch[1]);
        return;
      }
      if (/\s/.test(rest)) {
        explicitType = normalizeType(typeMatch[1]);
        line = rest;
      }
    }

    // 价格：500w / 1kw / 200W / 万 / 无偿
    let priceInfo = '';
    const priceMatch = line.match(/(\d+(?:\.\d+)?\s*(?:kw|KW|Kw|kW|w|W|万)|无偿|免费)/);
    if (priceMatch) {
      priceInfo = normalizePrice(priceMatch[1]);
      line = line.replace(priceMatch[0], ' ').replace(/\s+/g, ' ').trim();
    }

    const parts = line.split(/\s+/).filter(Boolean);
    if (parts.length < 2) {
      errors.push(`第 ${index + 1} 行：至少要有「老师 业务」，例如：焚川 嬷童降世 500w`);
      return;
    }

    const staffId = parts[0];
    let serviceName = parts[1];
    let note = parts.slice(2).join(' ');

    // 名额：盲盒b*1 / 盲盒1 / 一份*2
    let slots = 1;
    const starSlot = serviceName.match(/^(.*?)[*×xX]\s*(\d+)$/);
    if (starSlot) {
      serviceName = starSlot[1].trim();
      slots = Number.parseInt(starSlot[2], 10);
    } else {
      const attachedSlot = serviceName.match(/^(.*?(?:盲盒|盒|份|个|位|张))\s*(\d{1,2})$/);
      if (attachedSlot) {
        serviceName = attachedSlot[1].trim();
        slots = Number.parseInt(attachedSlot[2], 10);
      }
    }

    // 名额单独写成一句的情况：... 500w 2
    if (note && /^\d{1,2}\s*(?:位|个|份)?$/.test(note)) {
      slots = Number.parseInt(note, 10);
      note = '';
    }

    if (!Number.isFinite(slots) || slots < 1) slots = 1;

    // 盲盒 B / R 的常见价格（菜单顶部写的 500W / 300W），没写价格时补上
    serviceName = serviceName.replace(/盲盒\s*b/gi, '盲盒B').replace(/盲盒\s*r/gi, '盲盒R');
    if (!priceInfo) {
      if (/盲盒B/.test(serviceName)) priceInfo = '500w';
      else if (/盲盒R/.test(serviceName)) priceInfo = '300w';
    }

    const businessType = explicitType || inferBusinessType(serviceName, currentType);
    items.push({
      id: `loose-${index + 1}-${staffId}-${serviceName}`,
      businessType,
      staffId,
      serviceName,
      priceInfo,
      slots,
      note,
    });
  });

  if (!items.length && !errors.length) {
    errors.push('没有识别到菜单行，请按「2.老师 业务 价格 备注」的格式粘贴。');
  }

  return { items, errors };
}

/** 把菜单条目转回竖线格式，用于“识别并填入”后的编辑 */
export function serializeMenuItems(items: MenuItem[]): string {
  return items
    .map((item) => {
      const parts = [
        item.businessType,
        item.staffId,
        item.serviceName,
        item.priceInfo,
        String(item.slots),
      ];
      if (item.note) parts.push(item.note);
      return parts.join(' | ');
    })
    .join('\n');
}
