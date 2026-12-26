import { register } from 'node:module';

// The device's Node build may omit its optional native TypeScript stripper.
register('./typescript-loader.mjs', import.meta.url);
