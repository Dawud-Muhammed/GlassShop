<?php

namespace Tests;

use Illuminate\Foundation\Testing\TestCase as BaseTestCase;
use RuntimeException;

abstract class TestCase extends BaseTestCase
{
    public function createApplication()
    {
        $app = parent::createApplication();
        $connection = $app['db']->connection();

        // RefreshDatabase drops tables. Fail before it starts if configuration is stale.
        if (! $app->environment('testing') || $connection->getDriverName() !== 'pgsql'
            || $connection->getDatabaseName() !== 'luma_test') {
            throw new RuntimeException('Tests require a disposable PostgreSQL database named luma_test. Clear any cached configuration first.');
        }

        return $app;
    }
}
