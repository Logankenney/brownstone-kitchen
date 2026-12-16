// Generated media for Brownstone Kitchen (made with the Nano Banana / Artlist tools; nothing taken from other sites).
// Files in src/assets win: `npm run media:fetch` downloads the full-resolution originals there,
// so the deployed site never depends on the generator's CDN. Until then the remote copy is used.
const files = import.meta.glob('../assets/*.{jpg,png,webp,mp4}', { eager: true, query: '?url', import: 'default' }) as Record<string, string>
const pick = (...names: string[]) => names.map(n => files['../assets/' + n]).find(Boolean)

const remote = {
  table: 'https://cms-toolkit-artifacts.artlist.io/content/-t-e-x-t_-t-o_-i-m-a-g-e-v1/media__1/image-586d4f64-5546-4eea-9de4-c8c7b31438a6.png?Expires=2112690707&Key-Pair-Id=K2ZDLYDZI2R1DF&Signature=JOzV4tVwPdBze4oIUAHDHzTrMRYJPnmx154DwCsk2XqBd6tv5ZJrRETWlBFrCd5yG6aXjwBTcGI5890mtHYNm9R897ONadf~Su~qhthAUolbI~ANel0pqttNeLAhxgfR2rwVgQjFnNYckXRa4kxp5b8eJRGvdLCrgXDIgzywMAacmTl~fkhCF6rn6KGvvo4s~jSjWJ~nC~FJFNCu2HRaUVD-LSRjSTdUTPqvcnGh1xA7vwaZuo2xjuYyC7UbJJwM6T04~KChay4akQI-ETO5TBQBE96g1e9lt7AaiCoynl5NQkv7AnI7HXXX4icsT~y1ggar7~BvmxtFQcj5GEgUjA__',
  crumb: 'https://cms-toolkit-artifacts.artlist.io/content/-t-e-x-t_-t-o_-i-m-a-g-e-v1/media__9/image-659ad764-dcac-4325-8903-902000db73e9.png?Expires=2112690716&Key-Pair-Id=K2ZDLYDZI2R1DF&Signature=s91lQ7cpzNhQ-fCtpP4SvaF2LkR0yZ-GWGDD3IroTFiB7QP876ZmotsSB~4OzLLRL4g9eg3hYhLoZBA0BMZLe6HCoNDnHC3sZqqonFdlyUuiLPIfaK1kjrZs5ihnFjgjyT0~VhIZgwVa9Kade57bHBdPxv16dS7oS524Kcyi5QXR3BfGB4jY~8SI6arCDCk1ixmgqKzpuBozjbg52sNKSOkD3l3AUGaRq8yJy03iXgyI1oN~KvLYRdiulYU1tL6qUiBPyW6nVnoi1Awut~HbLW46ctCn8AjEo6KJdvHrAfCn~ekcpavGCdVN66gVSPDJged68u5QsemKhja4ze4huw__',
  tableVideo: 'https://cms-toolkit-artifacts.artlist.io/content/-e-x-t-e-r-n-a-l_-i-m-a-g-e_-t-o_-v-i-d-e-o-v1/media__7/-e-x-t-e-r-n-a-l_-i-m-a-g-e_-t-o_-v-i-d-e-o-b75d227f-fe4a-43c1-8e02-b35a11c5db5d.mp4?Expires=2112690906&Key-Pair-Id=K2ZDLYDZI2R1DF&Signature=rw1kaG-VVA5ISIeJOmSaW5EsRWLwlNyg2s~~rJsfZR0yf~oIA1ez1~sBe7e8xh8ePPZ~SL946eaqbMDJMtfwSKhwD5ssQPT084zYFCwLH3yOBSxilLmcc7o47upTytdd8Wjnse5ixS1RGF-DfuP6quLxgUeDiVIMGmM6n82J2pyoMJpDtYlIT7PfLvZUUuZbYzlQWJCPuK-ki9kChjosYN-BxxMKJebUfP2qfke2lmC9ONDaoiQNJcoensoYijU365BV1ERVKaheq8ryuZmin2nfZ3L8XXJrqcAFEt2H5MHzevY2dnHFb4jD-3zNAUoVm~AvMam-Oibfzke3XgwYCA__',
}
export { remote as remoteMedia }

// One rendered picture per product (scripts/product-render.py), named by the product's slug.
const productFiles = import.meta.glob('../assets/products/*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>
export const productRender = (slug: string): string | undefined => productFiles[`../assets/products/${slug}.webp`]

export const media = {
  table: { src: pick('table.png', 'table.jpg') ?? remote.table, alt: 'A round country sourdough, a long seeded loaf and a stack of seeded crackers on grey stone' },
  crumb: { src: pick('crumb.png', 'crumb.jpg') ?? remote.crumb, alt: 'Floured hands tearing open a sourdough loaf by a window' },
  tableVideo: { src: pick('table-video.mp4') ?? remote.tableVideo },
  // A filmed lake clip, if one is ever saved as src/assets/lake.mp4, plays over the painted scene on the home page.
  lakeVideo: { src: pick('lake.mp4') },
  // A photo of Logan's own saved as src/assets/front.jpg (or .png, .webp) wins over everything below.
  front: { src: pick('front.jpg', 'front.png', 'front.webp'), alt: 'A New York City brownstone' },
  // The Upper West Side street, rendered in 3D (scripts/street-render.py) with the live layer from lib/street.ts on top.
  // The painted lake film shows only if this file is missing.
  street: {
    src: pick('street.webp'), small: pick('street-1280.webp'),
    alt: 'A quiet Upper West Side street of brownstones at dusk in the snow. One stoop is wound with little lights, and under a green awning the bakery window glows with loaves on the shelves.',
  },
}
