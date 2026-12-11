const WIDTH = 36
const HEIGHT = 26

function drawPig() {
  const pixels = Array.from({ length: HEIGHT }, () => Array(WIDTH).fill(''))
  function rect(x, y, width, height, color) {
    for (let row = y; row < y + height; row++) {
      pixels[row].fill(color, x, x + width)
    }
  }
  function ellipse(x, y, rx, ry, color) {
    for (let row = 0; row < HEIGHT; row++) {
      for (let col = 0; col < WIDTH; col++) {
        if (((col - x) / rx) ** 2 + ((row - y) / ry) ** 2 <= 1) pixels[row][col] = color
      }
    }
  }
  const fur = '#ffc49e'
  const shadow = '#e99a79'
  const ear = '#b75171'
  const eye = '#452d32'
  // The tail and far legs sit behind the body.
  rect(31, 4, 2, 6, shadow)
  rect(33, 2, 3, 2, fur)
  rect(34, 4, 2, 3, fur)
  rect(32, 7, 3, 2, fur)
  rect(24, 18, 4, 6, shadow)
  rect(8, 19, 4, 6, shadow)
  ellipse(19, 12, 14, 10, shadow)
  ellipse(19, 11, 13, 9, fur)
  ellipse(11, 14, 10, 8, fur)
  rect(9, 19, 4, 6, fur)
  rect(18, 19, 4, 7, fur)
  rect(27, 18, 4, 5, fur)
  rect(3, 6, 5, 2, ear)
  rect(2, 8, 2, 2, ear)
  rect(4, 9, 4, 2, ear)
  rect(17, 6, 2, 4, ear)
  rect(19, 9, 5, 2, ear)
  rect(23, 7, 2, 3, ear)
  ellipse(8, 12, 1.2, 1.7, eye)
  ellipse(17, 13, 1.2, 1.7, eye)
  ellipse(10, 17, 5.6, 3.6, '#f0758a')
  rect(8, 16, 2, 3, eye)
  rect(12, 17, 2, 3, eye)

  const runs = []
  for (let y = 0; y < HEIGHT; y++) {
    let x = 0
    while (x < WIDTH) {
      const color = pixels[y][x]
      let end = x + 1
      while (end < WIDTH && pixels[y][end] === color) end++
      if (color) runs.push({
        id: y * WIDTH + x,
        style: 'left:' + x * 5 + 'rpx;top:' + y * 5 + 'rpx;width:' + (end - x) * 5 + 'rpx;background:' + color
      })
      x = end
    }
  }
  return runs
}

module.exports = drawPig()
