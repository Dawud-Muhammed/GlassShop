<?php

use App\Http\Controllers\DiscoveryController;
use App\Http\Controllers\PublicPageController;
use App\Shop\PublicPages;
use Illuminate\Support\Facades\Route;

Route::controller(PublicPageController::class)->group(function () {
    Route::get('/robots.txt', 'robots');
    Route::get('/sitemap.xml', 'sitemap');
    Route::get('/{section}', 'guide')->whereIn('section', PublicPages::SECTIONS)->name('discover.guide');
    Route::get('/branches/{branch}', 'branch')->whereNumber('branch')->name('discover.branch');
    Route::get('/collections/{slug}', 'collection')->where('slug', '[a-z0-9-]+')->name('discover.collection');
});

Route::middleware(['auth', 'staff'])->group(function () {
    Route::get('/admin/discovery', [DiscoveryController::class, 'index']);
    Route::get('/admin/discovery/sitemap', [PublicPageController::class, 'preview']);
    Route::post('/admin/discovery/history', [DiscoveryController::class, 'history'])->middleware('throttle:20,1,seo-history-');
    Route::post('/admin/discovery', [DiscoveryController::class, 'save'])->middleware('throttle:40,1,discover-');
});

Route::get('/{legacy}', [PublicPageController::class, 'redirect'])->where('legacy', '[a-z0-9][a-z0-9-]*');
