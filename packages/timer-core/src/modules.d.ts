// Tests read text fixtures as strings (Vite's `?raw` imports).
declare module "*?raw" {
  const text: string;
  export default text;
}
