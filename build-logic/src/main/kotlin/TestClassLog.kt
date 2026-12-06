import org.gradle.api.tasks.testing.TestDescriptor
import org.gradle.api.tasks.testing.TestListener
import org.gradle.api.tasks.testing.TestResult

/**
 * Prints each top-level test class as it starts and as it ends, with its result, count and time: Gradle otherwise prints
 * no test that passes, so a CI job cancelled at its time limit showed nothing of the class it was running. Nested classes
 * and parameterised methods (also suites with a class name) are left out.
 */
class TestClassLog : TestListener {
    override fun beforeSuite(suite: TestDescriptor) {
        topLevelClass(suite)?.let { println("$it started") }
    }

    override fun afterSuite(
        suite: TestDescriptor,
        result: TestResult,
    ) {
        topLevelClass(suite)?.let {
            val seconds = (result.endTime - result.startTime) / MILLIS_PER_SECOND
            println("$it ${result.resultType}: ${result.testCount} tests, ${result.failedTestCount} failed, $seconds s")
        }
    }

    override fun beforeTest(testDescriptor: TestDescriptor) = Unit

    override fun afterTest(
        testDescriptor: TestDescriptor,
        result: TestResult,
    ) = Unit

    private fun topLevelClass(suite: TestDescriptor): String? = suite.className?.takeIf { suite.parent?.className == null }

    private companion object {
        const val MILLIS_PER_SECOND = 1000.0
    }
}
