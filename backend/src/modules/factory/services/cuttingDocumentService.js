const PDFDocument = require('pdfkit');
const bwipjs = require('bwip-js');
const { getCuttingLay, getCuttingBundle } = require('./cuttingService');

const renderPdf = (render) => new Promise((resolve, reject) => {
  const document = new PDFDocument({ size: 'A4', margin: 42 });
  const chunks = [];
  document.on('data', (chunk) => chunks.push(chunk));
  document.on('end', () => resolve(Buffer.concat(chunks)));
  document.on('error', reject);
  try {
    render(document);
    document.end();
  } catch (error) {
    reject(error);
  }
});

const createCuttingChallanPdf = async (layId) => {
  const { lay, bundles } = await getCuttingLay(layId);
  const poNumber = lay.po_id?.po_number || '—';
  return renderPdf((document) => {
    document.fontSize(18).text('CUTTING CHALLAN', { align: 'center' });
    document.moveDown();
    document.fontSize(11);
    document.text(`Challan: ${lay.lay_no}`);
    document.text(`Buyer PO: ${poNumber}`);
    document.text(`Article: ${lay.article_id?.article_no || '—'} · ${lay.article_id?.description || ''}`);
    document.text(`Colour / size: ${lay.colour} / ${lay.size}`);
    document.text(`Marker: ${lay.marker_no || '—'} · ${lay.marker_length_cm ?? '—'} cm × ${lay.marker_width_cm ?? '—'} cm`);
    document.text(`Layers: ${lay.layers} · Ratio: ${JSON.stringify(lay.ratio || {})}`);
    document.text(`Cut OK: ${lay.cut_quantity} pcs · Rejected: ${lay.rejected_quantity} pcs`);
    document.text(`Fabric used: ${lay.fabric_used_base} cm · Returned: ${lay.returned_base} cm · End bits: ${lay.end_bits_base} cm`);
    document.text(`BOM expected: ${lay.expected_fabric_base ?? 'Not configured'} cm · Wastage flag: ${lay.wastage_status === 'CHECKED' ? (lay.wastage_flag ? 'YES' : 'NO') : 'NOT CONFIGURED'}`);
    document.moveDown().fontSize(13).text(`Generated bundles (${bundles.length})`);
    document.moveDown(0.5).fontSize(10);
    for (const bundle of bundles) {
      if (document.y > 740) document.addPage();
      document.text(`${bundle.bundle_number} · ${bundle.quantity} pcs · ${bundle.colour} / ${bundle.size}`);
    }
    document.moveDown();
    document.fontSize(8).fillColor('#555').text(`Created ${new Date(lay.createdAt).toISOString()}`);
  });
};

const createBundleTicketPdf = async (bundleId) => {
  const { bundle } = await getCuttingBundle(bundleId);
  const barcode = await bwipjs.toBuffer({
    bcid: 'code128',
    text: bundle.bundle_number,
    scale: 3,
    height: 12,
    includetext: true,
    textxalign: 'center',
  });
  return renderPdf((document) => {
    document.fontSize(18).text('CUTTING BUNDLE TICKET', { align: 'center' });
    document.moveDown();
    document.fontSize(14).text(bundle.bundle_number, { align: 'center' });
    document.image(barcode, 80, 145, { fit: [430, 110], align: 'center' });
    document.moveDown(8);
    document.fontSize(12).text(`Buyer PO: ${bundle.po_id?.po_number || '—'}`);
    document.text(`Article: ${bundle.article_id?.article_no || '—'} · ${bundle.article_id?.description || ''}`);
    document.text(`Colour / size: ${bundle.colour} / ${bundle.size}`);
    document.text(`Quantity: ${bundle.quantity - bundle.rejected_quantity} pcs · Rejected: ${bundle.rejected_quantity} pcs`);
    document.text(`Lay: ${bundle.lay_id?.lay_no || '—'}`);
    document.text(`Roll: ${(bundle.roll_ids || []).map((roll) => roll.roll_id).join(', ') || '—'}`);
  });
};

module.exports = { createCuttingChallanPdf, createBundleTicketPdf };
