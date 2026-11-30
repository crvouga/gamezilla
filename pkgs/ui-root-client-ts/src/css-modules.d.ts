declare module '*.module.css' {
  const classes: Readonly<Record<string, string>>;
  export default classes;
}

declare module '*.css';

declare module '*?inline' {
  const dataUrl: string;
  export default dataUrl;
}
