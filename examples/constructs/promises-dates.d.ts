declare function load(url: string): Promise<string>;
declare function now(): Date;
declare function saveAt(when: Date, data: string): Promise<boolean>;
