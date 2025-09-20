declare module 'verovio/esm' {
  export interface VerovioOptions {
    adjustPageHeight?: boolean;
    breaks?: 'none' | 'auto' | 'line' | 'smart';
    footer?: string;
    header?: string;
    inputFormat?: string;
    mmOutput?: boolean;
    pageHeight?: number;
    pageMarginBottom?: number;
    pageMarginLeft?: number;
    pageMarginRight?: number;
    pageMarginTop?: number;
    pageWidth?: number;
    scale?: number;
    svgBoundingBoxes?: boolean;
    svgViewBox?: boolean;
    svgRemoveXlink?: boolean;
    svgFormatRaw?: boolean;
    xmlIdSeed?: number;
    unit?: number;
    [key: string]: any;
  }

  export class VerovioToolkit {
    constructor();

    // Core methods
    loadData(data: string): boolean;
    loadFile(filename: string): boolean;
    loadZipDataBase64(data: string): boolean;
    loadZipDataBuffer(data: ArrayBuffer): boolean;

    // Rendering methods
    renderToSVG(pageNumber?: number): string;
    renderToMIDI(options?: object): string;
    renderToTimemap(options?: object): string;
    renderData(data: string, options?: object): string;

    // Get/Set methods
    getMEI(options?: object): string;
    getHumdrum(): string;
    getMusicXML(): string;
    getPageCount(): number;
    getPageWithElement(xmlId: string): number;
    getTimeForElement(xmlId: string): number;
    getNotatedIdForElement(xmlId: string): string;

    // Options
    setOptions(options: VerovioOptions): void;
    getOptions(): VerovioOptions;
    getAvailableOptions(): object;

    // Resource paths
    setResourcePath(path: string): void;

    // Edit methods
    edit(editorAction: object): boolean;
    editInfo(): object;

    // Utility methods
    getVersion(): string;
    getLog(): string;
    resetLogBuffer(): void;
    redoLayout(options?: object): void;
    redoPagePitchPosLayout(): void;

    // Selection and manipulation
    select(selection: object): boolean;
    getSelection(): object;
    resetToCurrentScoreDef(): boolean;

    // Element information
    getElementsAtTime(millisec: number): object;
    getElementsInTimeSpan(start: number, end: number): object;
    getElementAttr(xmlId: string): object;

    // MIDI playback
    getMIDIValuesForElement(xmlId: string): object;

    // Expansion
    getExpansionIdsForElement(xmlId: string): object;
    expandElement(xmlId: string): string;

    // Conversion methods
    convertMEIToHumdrum(mei: string): string;
    convertHumdrumToMEI(humdrum: string): string;
    convertMEIToMusicXML(mei: string): string;
    convertMusicXMLToMEI(musicxml: string): string;

    // Validation
    validatePAE(data: string): boolean;
    validateString(type: string, data: string): boolean;
  }
}