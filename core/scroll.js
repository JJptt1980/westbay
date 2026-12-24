// 表格右邊還有東西時右邊淡出，滑到底就收起來
export function watchScroll(root = document) {
  for (const el of root.querySelectorAll('.scroll')) {
    if (el.scrollWidth <= el.clientWidth + 2) continue;
    const upd = () => el.classList.toggle('more', el.scrollLeft + el.clientWidth < el.scrollWidth - 8);
    el.addEventListener('scroll', upd, { passive: true }); upd();
  }
}
