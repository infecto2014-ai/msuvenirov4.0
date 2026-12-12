import { afterEach, expect, test, vi } from 'vitest';
import { unzipSync } from 'fflate';
import { getDesignFiles } from './estimate-design';
import { readDesign } from './editor-storage';
import { letterPhotoArchives } from './editor-photo-files';
import { MAX_FILE_MB, validateFiles } from './order-files';

vi.mock('./editor-storage', () => ({ readDesign: vi.fn() }));
vi.mock('@/data/site', () => ({ site: { constructorUrl: new URL('../../public/konstruktor', import.meta.url).href } }));
afterEach(() => vi.unstubAllGlobals());

test('восстанавливает из сохранённой сметы макет, вид изделия и только использованные фотографии', async () => {
  vi.stubGlobal('location', { href: import.meta.url });
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aWGQAAAAASUVORK5CYII=', 'base64');
  const image = new File([png], 'print.png', { type: 'image/png' });
  const preview = new Blob(['preview'], { type: 'image/jpeg' });
  const placement = { sideId: 'front', areaId: 'chest', sideTitle: 'Перед', areaTitle: 'Грудь',
    x: 0, y: 0, w: 240, h: 130, zoneW: 280, zoneH: 380, dpi: 300, fileName: image.name, objects: [] };
  const photo = { src: 'data:image/png;base64,' + png.toString('base64') };
  const layer = { type: 'photoPrint', layout: 'letters', side: 'front', area: 'chest',
    x: 120, y: 65, w: 240, h: 130, slots: [{ asset: 'first' }, { asset: 'second' }, { asset: 'copy' }] };
  const unused = { ...layer, slots: [{ asset: 'private' }] };
  const doc = { id: 'saved', productId: 'tshirt', color: 'white', order: { quantity: 1 },
    assets: { first: photo, second: { src: 'data:image/jpeg;base64,/9j/2Q==' }, copy: photo,
      private: { src: 'invalid:must-never-be-read' } },
    elements: [layer, { ...unused, layout: 'collage' }, { ...unused, hidden: true }, { ...unused, opacity: 0 }, { ...unused, x: -300 },
      { ...unused, area: 'other' }, { ...unused, type: 'image' }] };
  vi.mocked(readDesign).mockResolvedValue({ doc, files: [image], placements: [placement], preview });
  const row = { id: 'shirt', title: 'Футболка', details: '', qty: 1, total: 0, unitPrice: 0 };
  const files = await getDesignFiles([row, { ...row, design: { key: 'saved', color: 'white', productId: 'tshirt', placements: [placement] } }]);
  expect(files.map(f => f.name)).toEqual(['print.png', 'preview-saved.jpg', 'Фото для букв — позиция 2, часть 1.zip']);
  expect(validateFiles(files)).toBeNull();
  const zip = unzipSync(new Uint8Array(await files[2].arrayBuffer()));
  expect(Object.keys(zip)).toEqual(['photo-01.png', 'photo-02.jpg']);
  expect(Buffer.from(zip['photo-01.png'])).toEqual(png);
  expect(Buffer.from(zip['photo-02.jpg'])).toEqual(Buffer.from('ffd8ffd9', 'hex'));
});

test('делит фотографии по лимиту вложения и останавливает заказ при слишком большом снимке', async () => {
  const limit = MAX_FILE_MB * 1024 * 1024;
  const data = (size: number) => 'data:image/png;base64,' + Buffer.alloc(size, 1).toString('base64');
  const files = await letterPhotoArchives([data(limit / 2), data(limit / 2 + 1)], 3);
  expect(files).toHaveLength(2);
  expect(files[1].name).toContain('позиция 3, часть 2.zip');
  expect(validateFiles(files)).toBeNull();
  await expect(letterPhotoArchives([data(limit)], 1)).rejects.toThrow(/Фото № 1.*20 МБ/);
});
