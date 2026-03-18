/** @type {import('next').NextConfig} */
import { dirname } from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const nextConfig = {
  /* config options here */
  reactCompiler: true,
  turbopack: {
    // Ensure Turbopack roots itself to this frontend folder instead of scanning up the FS.
    root: __dirname,
  },
};

export default nextConfig;
