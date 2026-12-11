const downloadAsFile = (content, filename, contentType = 'application/octet-stream') => {
  const a = document.createElement('a');
  const url = URL.createObjectURL(new Blob([content], { type: contentType }));
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
};

export default downloadAsFile;
