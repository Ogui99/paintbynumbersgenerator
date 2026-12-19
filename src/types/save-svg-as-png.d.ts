declare module "save-svg-as-png" {
    export function saveSvgAsPng(el: Element, filename: string, options?: object): Promise<void>;
}
