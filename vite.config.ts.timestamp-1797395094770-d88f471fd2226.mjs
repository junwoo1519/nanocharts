// vite.config.ts
import { defineConfig } from "file:///C:/toy/chart/node_modules/vite/dist/node/index.js";
import { resolve } from "path";
import { copyFileSync, existsSync } from "fs";
import dts from "file:///C:/toy/chart/node_modules/vite-plugin-dts/dist/index.mjs";
var __vite_injected_original_dirname = "C:\\toy\\chart";
var vite_config_default = defineConfig({
  plugins: [
    dts({
      include: ["src"],
      rollupTypes: true,
      afterBuild: () => {
        const dtsPath = resolve(__vite_injected_original_dirname, "dist/index.d.ts");
        const dctsPath = resolve(__vite_injected_original_dirname, "dist/index.d.cts");
        if (existsSync(dtsPath)) {
          copyFileSync(dtsPath, dctsPath);
        }
      }
    })
  ],
  build: {
    lib: {
      entry: resolve(__vite_injected_original_dirname, "src/index.ts"),
      name: "NanoCharts",
      fileName: (format) => `index.${format === "es" ? "js" : "cjs"}`,
      formats: ["es", "cjs"]
    },
    rollupOptions: {
      external: []
    }
  }
});
export {
  vite_config_default as default
};
//# sourceMappingURL=data:application/json;base64,ewogICJ2ZXJzaW9uIjogMywKICAic291cmNlcyI6IFsidml0ZS5jb25maWcudHMiXSwKICAic291cmNlc0NvbnRlbnQiOiBbImNvbnN0IF9fdml0ZV9pbmplY3RlZF9vcmlnaW5hbF9kaXJuYW1lID0gXCJDOlxcXFx0b3lcXFxcY2hhcnRcIjtjb25zdCBfX3ZpdGVfaW5qZWN0ZWRfb3JpZ2luYWxfZmlsZW5hbWUgPSBcIkM6XFxcXHRveVxcXFxjaGFydFxcXFx2aXRlLmNvbmZpZy50c1wiO2NvbnN0IF9fdml0ZV9pbmplY3RlZF9vcmlnaW5hbF9pbXBvcnRfbWV0YV91cmwgPSBcImZpbGU6Ly8vQzovdG95L2NoYXJ0L3ZpdGUuY29uZmlnLnRzXCI7aW1wb3J0IHsgZGVmaW5lQ29uZmlnIH0gZnJvbSAndml0ZSc7XG5pbXBvcnQgeyByZXNvbHZlIH0gZnJvbSAncGF0aCc7XG5pbXBvcnQgeyBjb3B5RmlsZVN5bmMsIGV4aXN0c1N5bmMgfSBmcm9tICdmcyc7XG5pbXBvcnQgZHRzIGZyb20gJ3ZpdGUtcGx1Z2luLWR0cyc7XG5cbmV4cG9ydCBkZWZhdWx0IGRlZmluZUNvbmZpZyh7XG4gIHBsdWdpbnM6IFtcbiAgICBkdHMoe1xuICAgICAgaW5jbHVkZTogWydzcmMnXSxcbiAgICAgIHJvbGx1cFR5cGVzOiB0cnVlLFxuICAgICAgYWZ0ZXJCdWlsZDogKCkgPT4ge1xuICAgICAgICBjb25zdCBkdHNQYXRoID0gcmVzb2x2ZShfX2Rpcm5hbWUsICdkaXN0L2luZGV4LmQudHMnKTtcbiAgICAgICAgY29uc3QgZGN0c1BhdGggPSByZXNvbHZlKF9fZGlybmFtZSwgJ2Rpc3QvaW5kZXguZC5jdHMnKTtcbiAgICAgICAgaWYgKGV4aXN0c1N5bmMoZHRzUGF0aCkpIHtcbiAgICAgICAgICBjb3B5RmlsZVN5bmMoZHRzUGF0aCwgZGN0c1BhdGgpO1xuICAgICAgICB9XG4gICAgICB9LFxuICAgIH0pLFxuICBdLFxuICBidWlsZDoge1xuICAgIGxpYjoge1xuICAgICAgZW50cnk6IHJlc29sdmUoX19kaXJuYW1lLCAnc3JjL2luZGV4LnRzJyksXG4gICAgICBuYW1lOiAnTmFub0NoYXJ0cycsXG4gICAgICBmaWxlTmFtZTogKGZvcm1hdCkgPT4gYGluZGV4LiR7Zm9ybWF0ID09PSAnZXMnID8gJ2pzJyA6ICdjanMnfWAsXG4gICAgICBmb3JtYXRzOiBbJ2VzJywgJ2NqcyddLFxuICAgIH0sXG4gICAgcm9sbHVwT3B0aW9uczoge1xuICAgICAgZXh0ZXJuYWw6IFtdLFxuICAgIH0sXG4gIH0sXG59KTtcbiJdLAogICJtYXBwaW5ncyI6ICI7QUFBNE4sU0FBUyxvQkFBb0I7QUFDelAsU0FBUyxlQUFlO0FBQ3hCLFNBQVMsY0FBYyxrQkFBa0I7QUFDekMsT0FBTyxTQUFTO0FBSGhCLElBQU0sbUNBQW1DO0FBS3pDLElBQU8sc0JBQVEsYUFBYTtBQUFBLEVBQzFCLFNBQVM7QUFBQSxJQUNQLElBQUk7QUFBQSxNQUNGLFNBQVMsQ0FBQyxLQUFLO0FBQUEsTUFDZixhQUFhO0FBQUEsTUFDYixZQUFZLE1BQU07QUFDaEIsY0FBTSxVQUFVLFFBQVEsa0NBQVcsaUJBQWlCO0FBQ3BELGNBQU0sV0FBVyxRQUFRLGtDQUFXLGtCQUFrQjtBQUN0RCxZQUFJLFdBQVcsT0FBTyxHQUFHO0FBQ3ZCLHVCQUFhLFNBQVMsUUFBUTtBQUFBLFFBQ2hDO0FBQUEsTUFDRjtBQUFBLElBQ0YsQ0FBQztBQUFBLEVBQ0g7QUFBQSxFQUNBLE9BQU87QUFBQSxJQUNMLEtBQUs7QUFBQSxNQUNILE9BQU8sUUFBUSxrQ0FBVyxjQUFjO0FBQUEsTUFDeEMsTUFBTTtBQUFBLE1BQ04sVUFBVSxDQUFDLFdBQVcsU0FBUyxXQUFXLE9BQU8sT0FBTyxLQUFLO0FBQUEsTUFDN0QsU0FBUyxDQUFDLE1BQU0sS0FBSztBQUFBLElBQ3ZCO0FBQUEsSUFDQSxlQUFlO0FBQUEsTUFDYixVQUFVLENBQUM7QUFBQSxJQUNiO0FBQUEsRUFDRjtBQUNGLENBQUM7IiwKICAibmFtZXMiOiBbXQp9Cg==
