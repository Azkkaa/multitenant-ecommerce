import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Star, ShoppingCart, Check, Package } from 'lucide-react';
import { useCart } from '../context/CartContext.jsx';
import { formatIDR } from '../lib/format.js';

export default function ProductCard({ product }) {
  const { items, addToCart } = useCart();
  const [added, setAdded] = useState(false);

  const stock = Number(product.stock ?? 0);
  const isOutOfStock = stock <= 0 || product.inStock === false;
  const isLowStock = !isOutOfStock && stock <= 5;
  const cartEntry = items.find((item) => item.id === product.id);
  const atMaxStock = !isOutOfStock && (cartEntry?.quantity || 0) >= stock;

  const handleAddToCart = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (isOutOfStock || atMaxStock) return;
    addToCart(product, 1);
    setAdded(true);
    setTimeout(() => setAdded(false), 1200);
  };

  return (
    <article className="group bg-white rounded-2xl border border-[var(--border-tint)] overflow-hidden shadow-xs hover:shadow-md transition-all duration-200 flex flex-col">
      {/* Product Image Link */}
      <Link
        to={`/product/${product.id}`}
        className="relative block aspect-[4/3] bg-slate-50 overflow-hidden"
      >
        {product.imageUrl ? (
          <img
            src={product.imageUrl}
            alt={product.name}
            className={`w-full h-full object-cover transition-transform duration-300 ${
              isOutOfStock ? 'opacity-60 grayscale-[30%]' : 'group-hover:scale-105'
            }`}
            loading="lazy"
          />
        ) : (
          <div
            className={`w-full h-full flex items-center justify-center bg-[var(--surface-tint)] text-[var(--color-primary)] ${
              isOutOfStock ? 'opacity-60 grayscale-[30%]' : ''
            }`}
          >
            <Package className="w-10 h-10 opacity-60" />
          </div>
        )}

        {product.category && (
          <span className="absolute top-3 left-3 px-2.5 py-1 text-xs font-semibold bg-[var(--surface-tint)] text-[var(--color-primary)] border border-[var(--border-tint)] backdrop-blur-xs rounded-full shadow-2xs">
            {product.category}
          </span>
        )}

        {isOutOfStock && (
          <span className="absolute top-3 right-3 px-2.5 py-1 text-xs font-bold bg-slate-900/85 text-white rounded-full shadow-sm backdrop-blur-xs">
            Stok Habis
          </span>
        )}

        {isLowStock && (
          <span className="absolute bottom-3 left-3 px-2.5 py-0.5 text-[11px] font-bold bg-amber-50/95 text-amber-800 border border-amber-200 rounded-full shadow-2xs">
            Sisa {stock}
          </span>
        )}
      </Link>

      {/* Product Content */}
      <div className="p-5 flex-1 flex flex-col justify-between">
        <div>
          {/* Rating */}
          {product.rating > 0 && (
            <div className="flex items-center gap-1.5 mb-2">
              <div className="flex items-center text-amber-500">
                <Star className="w-4 h-4 fill-amber-400 stroke-amber-400" />
              </div>
              <span className="text-xs font-bold text-slate-700">{product.rating}</span>
              {product.reviewCount > 0 && (
                <span className="text-xs text-slate-400">({product.reviewCount})</span>
              )}
            </div>
          )}

          {/* Title */}
          <h3 className="font-bold text-slate-900 group-hover:text-[var(--color-primary)] transition-colors line-clamp-1 text-base">
            <Link to={`/product/${product.id}`}>{product.name}</Link>
          </h3>

          {/* Short description */}
          <p className="mt-1.5 text-xs text-slate-500 line-clamp-2 leading-relaxed">
            {product.description}
          </p>
        </div>

        {/* Price & Action */}
        <div className="mt-5 pt-4 border-t border-[var(--border-tint)] flex items-center justify-between gap-3">
          <div>
            <span className="text-[11px] text-slate-400 block font-medium uppercase tracking-wider">
              Price
            </span>
            <span className="text-base sm:text-lg font-extrabold text-slate-900">
              {formatIDR(product.price)}
            </span>
            {atMaxStock && (
              <span className="block text-[10px] font-semibold text-amber-700 mt-0.5">
                Maks. stok
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={handleAddToCart}
            disabled={isOutOfStock || atMaxStock}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold text-white shadow-xs transition-all duration-150 active:scale-95 bg-[var(--color-primary)] hover:brightness-95 disabled:opacity-50 disabled:cursor-not-allowed"
            aria-label={
              isOutOfStock
                ? `${product.name} stok habis`
                : atMaxStock
                ? `${product.name} mencapai batas stok`
                : `Add ${product.name} to cart`
            }
          >
            {isOutOfStock ? (
              <span>Stok Habis</span>
            ) : atMaxStock ? (
              <span>Maks. stok</span>
            ) : added ? (
              <>
                <Check className="w-4 h-4 stroke-[2.5]" />
                <span>Added</span>
              </>
            ) : (
              <>
                <ShoppingCart className="w-4 h-4" />
                <span>Add to Cart</span>
              </>
            )}
          </button>
        </div>
      </div>
    </article>
  );
}
