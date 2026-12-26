/** 폰 모양을 쓰는 폭인지 */
export const isPhone = (): boolean => matchMedia('(width < 640px)').matches;
