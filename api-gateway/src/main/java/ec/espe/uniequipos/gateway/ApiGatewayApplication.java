package ec.espe.uniequipos.gateway;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

@SpringBootApplication
public class ApiGatewayApplication {

	public static void main(String[] args) {
		RedConfig.cacheCorta();
		SpringApplication.run(ApiGatewayApplication.class, args);
	}

}
