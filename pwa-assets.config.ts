import {
  combinePresetAndAppleSplashScreens,
  defineConfig,
  minimal2023Preset,
} from '@vite-pwa/assets-generator/config'

// Genera icone + splash screen iPhone a partire da public/logo.svg
// Comando: npm run icons
export default defineConfig({
  headLinkOptions: { preset: '2023' },
  preset: combinePresetAndAppleSplashScreens(
    {
      ...minimal2023Preset,
      maskable: { ...minimal2023Preset.maskable, resizeOptions: { background: '#FFFFFF' } },
      apple: { ...minimal2023Preset.apple, resizeOptions: { background: '#FFFFFF' } },
    },
    {
      padding: 0.62,
      resizeOptions: { background: '#FFFFFF', fit: 'contain' },
      linkMediaOptions: { log: true, addMediaScreen: true, basePath: '/', xhtml: false },
      png: { compressionLevel: 9, quality: 70 },
      name: (landscape, size) =>
        `splash/apple-splash-${landscape ? 'landscape' : 'portrait'}-${size.width}x${size.height}.png`,
    },
    ['iPhone 17 Pro Max', 'iPhone 17 Pro', 'iPhone 17', 'iPhone Air', 'iPhone 16 Pro Max', 'iPhone 16 Pro', 'iPhone 16', 'iPhone 15 Pro Max', 'iPhone 15', 'iPhone 14 Plus', 'iPhone 13', 'iPhone 13 mini', 'iPhone 11', 'iPhone SE 4.7"'],
  ),
  images: ['public/logo.svg'],
})
