/**
 * Eklemeli sıralama: `order` içindeki indeksleri `keys[indeks]` değerine göre artan dizer (kararlı).
 * Askerler kare başına bir iki piksel kaydığı için dizi neredeyse sıralı kalır;
 * bu durumda maliyet O(n + yer değiştirme), yani her karede baştan sıralamaktan çok ucuz.
 */
export function insertionSortBy(order: Int32Array, keys: Float32Array): void {
  for (let i = 1; i < order.length; i++) {
    const v = order[i];
    const k = keys[v];
    let j = i - 1;
    while (j >= 0 && keys[order[j]] > k) {
      order[j + 1] = order[j];
      j--;
    }
    order[j + 1] = v;
  }
}
